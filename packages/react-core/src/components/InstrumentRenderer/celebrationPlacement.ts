/**
 * The box the completion message occupies, as percentages of the panel: the check mark, the heading
 * and the lines under them sit inside it. A celebration that draws a mark at a point — rather than
 * one that passes through, as the balloons and the confetti do — keeps out of it, so nothing is
 * drawn on top of what the subject is reading.
 */
const MESSAGE_BOX = { bottom: 72, left: 30, right: 70, top: 28 };

/** Picks a point in [0, 100) that is outside `from`–`to`, without ever having to pick twice. */
const outside = (from: number, to: number) => {
  const picked = Math.random() * (100 - (to - from));
  return picked < from ? picked : picked + (to - from);
};

/**
 * Where to draw one mark of a celebration, as percentages of the panel it is laid over, clear of the
 * completion message in the middle.
 */
export const placeClearOfMessage = () => {
  const left = Math.random() * 100;
  const isOverMessage = left > MESSAGE_BOX.left && left < MESSAGE_BOX.right;
  return {
    left: `${left}%`,
    top: `${isOverMessage ? outside(MESSAGE_BOX.top, MESSAGE_BOX.bottom) : Math.random() * 100}%`
  };
};
