#!/usr/bin/env node
'use strict';
/* Проверка всех паков спрайтов по assets/fighters/contract.json. */
const {checkAll, formatResult} = require('./fighter-contract.cjs');

try {
  const result = checkAll();
  for (const line of formatResult(result)) {
    if (line.startsWith('error: ')) console.error(line);
    else if (line.startsWith('warning: ')) console.warn(line);
    else console.log(line);
  }
  process.exit(result.errors.length ? 1 : 0);
} catch (error) {
  console.error('CHECK-SPRITES: ' + (error && error.message || error));
  process.exit(1);
}
