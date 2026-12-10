//! "Mirror to folder": keeps a plain Markdown copy of a project in a folder the
//! writer chose. The app sends the full set of files each time; this writes the
//! ones that changed and removes Markdown files of chapters/notes that no longer
//! exist (only inside the `chapters` and `notes` subfolders, never elsewhere).

use serde::Deserialize;
use std::collections::HashSet;
use std::ffi::OsString;
use std::fs;
use std::path::{Component, Path, PathBuf};

#[derive(Deserialize)]
pub struct MirrorFile {
    pub path: String,
    pub contents: String,
}

/// Subfolders the mirror manages; stale `.md` files are removed only from these.
const MANAGED_DIRS: [&str; 2] = ["chapters", "notes"];

/// A relative path made only of normal components (no `..`, no root, no drive).
fn safe_relative(path: &str) -> Option<&Path> {
    let p = Path::new(path);
    let ok = !path.is_empty() && p.components().all(|c| matches!(c, Component::Normal(_)));
    ok.then_some(p)
}

/// Writes via a temporary file and a rename, so a crash never leaves half a chapter.
fn write_atomic(target: &Path, contents: &str) -> std::io::Result<()> {
    let mut tmp = OsString::from(target.as_os_str());
    tmp.push(".tmp");
    let tmp = PathBuf::from(tmp);
    fs::write(&tmp, contents)?;
    fs::rename(&tmp, target)
}

/// Returns how many files were written (unchanged files are skipped).
pub fn sync_folder(root: &Path, files: &[MirrorFile]) -> Result<usize, String> {
    if !root.is_dir() {
        return Err("The mirror folder no longer exists.".into());
    }
    let mut keep = HashSet::new();
    let mut written = 0;
    for f in files {
        let rel = safe_relative(&f.path).ok_or_else(|| format!("Refusing unsafe path: {}", f.path))?;
        let target = root.join(rel);
        if let Some(parent) = target.parent() {
            fs::create_dir_all(parent).map_err(|e| e.to_string())?;
        }
        if fs::read_to_string(&target).ok().as_deref() != Some(f.contents.as_str()) {
            write_atomic(&target, &f.contents).map_err(|e| e.to_string())?;
            written += 1;
        }
        keep.insert(target);
    }
    for dir in MANAGED_DIRS {
        let Ok(entries) = fs::read_dir(root.join(dir)) else { continue };
        for entry in entries.flatten() {
            let path = entry.path();
            let is_md = path.extension().is_some_and(|e| e == "md");
            if is_md && path.is_file() && !keep.contains(&path) {
                fs::remove_file(&path).map_err(|e| e.to_string())?;
            }
        }
    }
    Ok(written)
}

#[tauri::command]
pub fn mirror_sync(root: String, files: Vec<MirrorFile>) -> Result<usize, String> {
    sync_folder(Path::new(&root), &files)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn file(path: &str, contents: &str) -> MirrorFile {
        MirrorFile { path: path.into(), contents: contents.into() }
    }

    #[test]
    fn writes_files_and_skips_unchanged() {
        let dir = tempfile::tempdir().unwrap();
        let files = vec![file("chapters/01-a.md", "One"), file("project.json", "{}")];
        assert_eq!(sync_folder(dir.path(), &files).unwrap(), 2);
        assert_eq!(fs::read_to_string(dir.path().join("chapters/01-a.md")).unwrap(), "One");
        assert_eq!(sync_folder(dir.path(), &files).unwrap(), 0);
    }

    #[test]
    fn removes_stale_chapters_but_nothing_else() {
        let dir = tempfile::tempdir().unwrap();
        sync_folder(dir.path(), &[file("chapters/01-old.md", "x"), file("notes/n.md", "y")]).unwrap();
        fs::write(dir.path().join("my-own-file.md"), "keep me").unwrap();
        fs::write(dir.path().join("chapters/picture.png"), "keep me too").unwrap();

        sync_folder(dir.path(), &[file("chapters/01-new.md", "x")]).unwrap();

        assert!(!dir.path().join("chapters/01-old.md").exists());
        assert!(!dir.path().join("notes/n.md").exists());
        assert!(dir.path().join("chapters/01-new.md").exists());
        assert!(dir.path().join("my-own-file.md").exists());
        assert!(dir.path().join("chapters/picture.png").exists());
    }

    #[test]
    fn refuses_paths_outside_the_folder() {
        let dir = tempfile::tempdir().unwrap();
        for bad in ["../escape.md", "/etc/passwd", "chapters/../../x.md", ""] {
            assert!(sync_folder(dir.path(), &[file(bad, "x")]).is_err(), "{bad}");
        }
    }

    #[test]
    fn errors_when_the_folder_is_gone() {
        let dir = tempfile::tempdir().unwrap();
        let gone = dir.path().join("missing");
        assert!(sync_folder(&gone, &[file("a.md", "x")]).is_err());
    }
}
