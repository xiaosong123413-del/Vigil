import type { Ambience } from './audio'
import snow from './assets/scenes/snow.jpg'
import morning from './assets/scenes/morning.jpg'
import sea from './assets/scenes/sea.jpg'
import rain from './assets/scenes/rain.jpg'
import campfire from './assets/scenes/campfire.jpg'
import train from './assets/scenes/train.jpg'
import snowV from './assets/scenes/snow.mp4'
import morningV from './assets/scenes/morning.mp4'
import seaV from './assets/scenes/sea.mp4'
import rainV from './assets/scenes/rain.mp4'
import campfireV from './assets/scenes/campfire.mp4'
import trainV from './assets/scenes/train.mp4'

export interface Scene {
  id: string
  name: string
  tag: string
  /** Real photographic background (AI-generated via 智谱 cogview, watermark cropped). */
  img: string
  /** Looping cinemagraph (AI-generated via 智谱 cogvideox); poster falls back to img. */
  video: string
  /** Gradient fallback shown behind the image while it loads. */
  gradient: string
  /** Procedural ambient sound paired with the scene. */
  ambience: Ambience
}

export const SCENES: Scene[] = [
  { id: 'snow', name: '雪山书房', tag: '静谧', img: snow, video: snowV, gradient: 'linear-gradient(160deg,#2b3f57,#5b7f9e 45%,#cdddea)', ambience: 'wind' },
  { id: 'morning', name: '清晨窗边', tag: '温暖', img: morning, video: morningV, gradient: 'linear-gradient(155deg,#5a4327,#caa06a 52%,#f0d9b3)', ambience: 'wind' },
  { id: 'sea', name: '海边书房', tag: '开阔', img: sea, video: seaV, gradient: 'linear-gradient(160deg,#0f3b39,#1d6e6a 45%,#7fc7bd)', ambience: 'ocean' },
  { id: 'rain', name: '雨夜书桌', tag: '专注', img: rain, video: rainV, gradient: 'linear-gradient(160deg,#10182a,#27375a 55%,#5a6e9a)', ambience: 'rain' },
  { id: 'campfire', name: '湖畔篝火', tag: '松弛', img: campfire, video: campfireV, gradient: 'linear-gradient(160deg,#2a1606,#7a3a1e 50%,#d98b4a)', ambience: 'fire' },
  { id: 'train', name: '夜行列车', tag: '旅途', img: train, video: trainV, gradient: 'linear-gradient(160deg,#241a3a,#3a2c52 50%,#7d6aa8)', ambience: 'wind' }
]

export function sceneById(id: string): Scene {
  return SCENES.find((s) => s.id === id) ?? SCENES[0]
}
