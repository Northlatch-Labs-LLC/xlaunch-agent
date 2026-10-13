/** Flatten any thrown value into a loggable plain object. */
export function shapeError(error) {
  return { name: error?.name, message: error?.message }
}
