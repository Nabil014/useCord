import { randomInt, randomUUID } from 'node:crypto'
import type { BoardElement } from '../../../shared/schema.ts'

const COLORS = ['#b2f2bb', '#ffc9c9', '#a5d8ff']
const WIDTH = 280, HEIGHT = 240, GAP = 40, PADDING = 20, SIZE = 20, LINE = 1.25

/** Notes side by side on a whiteboard, each with its title, in Excalidraw's format. What is missing it fills in by itself. */
export function stickies(titles: string[]): BoardElement[] {
  const common = (layer: number, x: number, y: number, width: number, height: number, group: string) => ({
    id: randomUUID(), index: `a${layer}`, version: 1, versionNonce: randomInt(2 ** 31), isDeleted: false, x, y, width, height, groupIds: [group],
    angle: 0, strokeColor: '#1e1e1e', fillStyle: 'solid', strokeWidth: 1, strokeStyle: 'solid', roughness: 0, opacity: 100, seed: randomInt(2 ** 31),
  })
  return titles.flatMap((title, i): BoardElement[] => {
    const x = i * (WIDTH + GAP), group = randomUUID()
    return [
      { ...common(i * 2, x, 0, WIDTH, HEIGHT, group), type: 'rectangle', backgroundColor: COLORS[i % COLORS.length], roundness: { type: 3 } },
      { ...common(i * 2 + 1, x + PADDING, PADDING, WIDTH - PADDING * 2, SIZE * LINE, group), type: 'text', backgroundColor: 'transparent',
        text: title, originalText: title, fontSize: SIZE, fontFamily: 2, textAlign: 'left', verticalAlign: 'top', lineHeight: LINE, autoResize: false },
    ]
  })
}
