import assert from 'node:assert/strict';
import type { Locator } from 'playwright';

/** Move beyond tap tolerance and return before releasing the captured pointer. */
export async function dragFromControl(control: Locator) {
  await control.hover();
  const box = (await control.boundingBox())!;
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  const mouse = control.page().mouse;
  await mouse.down();
  await mouse.move(x, y - 40);
  await mouse.move(x, y);
  await mouse.up();
  return { x, y };
}

/** Leave the control under pointer capture without exceeding tap tolerance. */
export async function assertPressCancelsOutside(control: Locator) {
  await control.scrollIntoViewIfNeeded();
  const { x, y, height } = (await control.boundingBox())!;
  const mouse = control.page().mouse;
  const background = () => control.evaluate((node) => getComputedStyle(node).backgroundColor);
  await mouse.move(x + 2, y + height / 2);
  const resting = await background();
  await mouse.down();
  try {
    assert.equal(await control.getAttribute('data-pointer-pressed'), '');
    assert.notEqual(await background(), resting, 'holding the control shows press feedback');
    await mouse.move(x - 2, y + height / 2);
    assert.equal(await control.getAttribute('data-pointer-pressed'), null);
  } finally {
    await mouse.up();
  }
}
