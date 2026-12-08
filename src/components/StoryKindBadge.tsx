import { storyKind } from '../lib/story-kinds'
import type { StoryCategory } from '../types'

export default function StoryKindBadge({ category }: { category?: StoryCategory }) {
  const kind = storyKind(category)
  return (
    <span className="story-kind-badge" data-kind={kind.id}>
      <span aria-hidden="true">{kind.icon}</span>
      {kind.label}
    </span>
  )
}
