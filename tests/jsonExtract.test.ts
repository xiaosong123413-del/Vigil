import { describe, it, expect } from 'vitest'
import { extractFirstJsonObject } from '../src/main/core/jsonExtract'

describe('extractFirstJsonObject', () => {
  it('parses bare json', () => {
    expect(extractFirstJsonObject('{"level":"fully","reasoning":"x","reminder":""}').level).toBe('fully')
  })
  it('unwraps markdown fence', () => {
    expect(extractFirstJsonObject('```json\n{"level":"distracted"}\n```').level).toBe('distracted')
  })
  it('finds object inside prose with nested braces', () => {
    const t = '好的：{"level":"wandering","meta":{"a":1}} 完毕'
    expect(extractFirstJsonObject(t).meta.a).toBe(1)
  })
  it('returns null when no object', () => {
    expect(extractFirstJsonObject('no json here')).toBeNull()
  })
})
