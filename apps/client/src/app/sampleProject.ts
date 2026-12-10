import type { DocMeta, ProjectMeta } from '@spanreed/model'

// Static demo content for the Phase 0 mock. Replaced by real Yjs-backed projects in Phase 1.

const docs: DocMeta[] = [
  { id: 'c1', kind: 'chapter', title: 'The Letter', status: 'done' },
  { id: 'c2', kind: 'chapter', title: 'Crossing the Weir', status: 'revising' },
  { id: 'c3', kind: 'chapter', title: 'Lanterns at Low Tide', status: 'draft' },
  { id: 'c4', kind: 'chapter', title: 'What the Ferryman Kept', status: 'draft' },
  { id: 'c5', kind: 'chapter', title: 'Untitled', status: 'idea' },
  { id: 'n1', kind: 'note', title: 'Characters', status: 'draft' },
  { id: 'n2', kind: 'note', title: 'Outline', status: 'draft' },
  { id: 'n3', kind: 'note', title: 'Canon facts', status: 'draft' },
]

export const sampleProject: ProjectMeta = {
  id: 'demo',
  title: 'The Lantern Road',
  chapterOrder: ['c1', 'c2', 'c3', 'c4', 'c5'],
  docs: Object.fromEntries(docs.map((d) => [d.id, d])),
  createdAt: '2026-12-10T00:00:00Z',
  updatedAt: '2026-12-10T00:00:00Z',
}

export const sampleChapterText = `The tide had gone out further than Wren had ever seen it, far enough that the old ferry posts stood up out of the mud like a row of crooked teeth.

She counted them as she walked. Eleven, twelve. The thirteenth was missing, and in its place someone had left a lantern, unlit, its glass beaded with salt.

"You're late," said a voice behind her.

Wren didn't turn. She knew the voice the way she knew the creak of the third stair at home, the way she knew which floorboard hid the letter. *Late* was generous. She was eleven years late, and they both knew it.

***

The ferryman's hut smelled of tar and woodsmoke and something sweeter underneath, like apples left too long in a drawer. Aster set the kettle on without asking whether she wanted tea.

"You kept it," Wren said, nodding at the lantern she'd carried in.

"I kept a lot of things."`
