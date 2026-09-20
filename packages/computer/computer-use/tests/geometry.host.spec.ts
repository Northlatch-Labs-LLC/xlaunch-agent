import { describe, expect, it } from 'vitest'
import { CHARACTER_KEY_CODES, KEY_CODES, toScreenPoint } from '../src/index.ts'

// A 1536x960-point display captured at 1280 px wide: the arrangement the
// engine was developed against, where a screenshot pixel is 1.2 points.
const geometry = { imageWidth: 1280, imageHeight: 800, pointsWidth: 1536, pointsHeight: 960 }

describe('screenshot pixel to screen point', () => {
  it('scales both axes by the display-to-image ratio', () => {
    expect(toScreenPoint(geometry, 0, 0)).toEqual({ x: 0, y: 0 })
    expect(toScreenPoint(geometry, 640, 400)).toEqual({ x: 768, y: 480 })
    expect(toScreenPoint(geometry, 100, 50)).toEqual({ x: 120, y: 60 })
  })

  it('scales each axis by its own ratio when the image was not resized uniformly', () => {
    const uneven = { imageWidth: 1000, imageHeight: 500, pointsWidth: 2000, pointsHeight: 1500 }
    expect(toScreenPoint(uneven, 10, 10)).toEqual({ x: 20, y: 30 })
  })

  it('accepts the last pixel and refuses the first one past it', () => {
    expect(toScreenPoint(geometry, 1279, 799)).toEqual({ x: 1279 * 1.2, y: 799 * 1.2 })
    expect(() => toScreenPoint(geometry, 1280, 799)).toThrow(RangeError)
    expect(() => toScreenPoint(geometry, 1279, 800)).toThrow(RangeError)
  })

  it('refuses negative and non-finite pixels', () => {
    expect(() => toScreenPoint(geometry, -1, 0)).toThrow(RangeError)
    expect(() => toScreenPoint(geometry, 0, -0.5)).toThrow(RangeError)
    expect(() => toScreenPoint(geometry, Number.NaN, 0)).toThrow(RangeError)
    expect(() => toScreenPoint(geometry, 0, Number.POSITIVE_INFINITY)).toThrow(RangeError)
  })
})

describe('key codes', () => {
  it('carries the shortcut letters at their ANSI key codes', () => {
    // Command+C, Command+V, Command+A, Command+Z are read from the key code.
    expect(CHARACTER_KEY_CODES.c).toBe(8)
    expect(CHARACTER_KEY_CODES.v).toBe(9)
    expect(CHARACTER_KEY_CODES.a).toBe(0)
    expect(CHARACTER_KEY_CODES.z).toBe(6)
  })

  it('gives every character key a distinct code, and none collides with a named key', () => {
    const characters = Object.values(CHARACTER_KEY_CODES)
    expect(new Set(characters).size).toBe(characters.length)
    // Enter and Return are one key under two names; every other named key is distinct.
    const named = new Set(Object.values(KEY_CODES))
    for (const code of characters) expect(named.has(code)).toBe(false)
  })
})
