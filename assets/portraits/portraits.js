'use strict';
// side is the player's position on the screen.
function drawPortrait(ctx, fighter, side, x, y, size) {
  const flip = fighter.nativeSide !== side;
  ctx.save();
  try {
    ctx.translate(x + (flip ? size : 0), y);
    if (flip) ctx.scale(-1, 1);
    ctx.drawImage(fighter.image, 0, 0, size, size);
  } finally {
    ctx.restore();
  }
}
