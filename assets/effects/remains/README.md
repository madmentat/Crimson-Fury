# Останки для фаталити

В `frames/` лежат PNG с прозрачным фоном. `sprites.json` задаёт порядок кадров и точки привязки для упаковки в два WebP-атласа. Сборка `python3 tools/build-web-assets.py` обновляет атласы и манифест.

- `stand`, `kneel`, `lie`, `sit` — позы скелета с черепом.
- `headlessStand`, `headlessKneel`, `headlessLie` — неподвижные позы без головы. `beheaded` проигрывает падение из положения стоя и оставляет тело лежать.
- Череп можно запустить отдельно. Он вращается в полёте и меняет кадр при приземлении.
- Прах можно наложить отдельно от скелета. `spread` оставляет рассыпанный прах, `heap` — кучку, `scorch` — плоский след. При `billow: false` остаётся только выбранный след на земле.

При подготовке фаталити вызовите `await MK.Effects.prepareRemains()` или загрузите один атлас через `prepareRemains('bones')` / `prepareRemains('ash')`. Когда у проигравшего установлен `isDead`, на нужном такте можно вызвать любую комбинацию эффектов:

```js
MK.Effects.showSkeleton(loser, 'beheaded');
MK.Effects.addSeveredSkull(loser.x, loser.y - loser.char.bodyH,
  4 * loser.facing, -5, loser.char.bodyH, loser.facing);
MK.Effects.addClothingAsh(loser.x, MK.GROUND, {shape: 'heap'});
```

При вызове `showSkeleton(loser)` поза берётся из `loser.finishPose`. Если поле пустое, скелет лежит. В парном фаталити отображение скелета начинается, когда проигравший снова рисуется отдельно. Останки удаляются вместе с остальными эффектами при сбросе раунда.
