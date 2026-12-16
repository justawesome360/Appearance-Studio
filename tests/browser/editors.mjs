import assert from 'node:assert/strict';
import { waitFor } from './harness.mjs';

export async function checkEditors(dashboard, origin, { read, save }) {
  const evaluate = expression => dashboard.evaluate(expression);
  await dashboard.activate();
  await dashboard.navigate(origin + '/ui/dashboard.html#appearance');

  function button(label) {
    return evaluate(`(() => {
      const button = [...document.querySelectorAll('.editor-page button')]
        .find(node => node.textContent.trim() === ${JSON.stringify(label)});
      if (!button || button.disabled) throw new Error('Missing or disabled ' + ${JSON.stringify(label)});
      button.click();
      return true;
    })()`);
  }

  const accentSelector = 'input[aria-label="Primary accent"]';
  const accentInput = `document.querySelector(${JSON.stringify(accentSelector)})`;
  const accentSample = `getComputedStyle(document.querySelector('.editor-sample'))
    .getPropertyValue('--as-accent').trim()`;

  async function editAccent(color) {
    await waitFor('appearance color control', () => evaluate(`Boolean(${accentInput})`));
    await evaluate(`(() => {
      const input = ${accentInput};
      input.value = ${JSON.stringify(color)};
      input.dispatchEvent(new Event('input', {bubbles:true}));
      input.dispatchEvent(new Event('change', {bubbles:true}));
    })()`);
    await waitFor('live appearance sample color', async () => (await evaluate(accentSample)) === color);
  }

  const before = await read();
  await editAccent('#3465a4');
  assert.equal(await evaluate(`Boolean([...document.querySelectorAll('.appearance-preview-column button')]
    .find(node => node.textContent.trim() === 'Save changes'))`), true);
  await button('Undo');
  assert.equal(await evaluate(`${accentInput}.value`), before.ui.dashboard.colors.accent);
  await button('Redo');
  assert.equal(await evaluate(`${accentInput}.value`), '#3465a4');
  await button('Save changes');
  await waitFor('saved dashboard accent', async () => (await read()).ui.dashboard.colors.accent === '#3465a4');
  assert.equal((await read()).ui.popup.colors.accent, before.ui.popup.colors.accent);

  const preset = { id: 'editor-fixture', name: 'Editor fixture', appearance: before.ui.dashboard };
  await save({ themes: [...before.themes, preset] });
  await dashboard.navigate(origin + '/ui/dashboard.html#appearance?preset=' + preset.id);
  await waitFor('preset editor destination', () => evaluate(
    `document.querySelector('.editor-page select')?.value === ${JSON.stringify('preset:' + preset.id)}`,
  ));
  await editAccent('#884466');
  await button('Save changes');
  await waitFor('saved custom preset accent', async () => (await read()).themes.find(theme => theme.id === preset.id)?.appearance.colors.accent === '#884466');
  assert.equal((await read()).ui.dashboard.colors.accent, '#3465a4');

  async function copy(target) {
    await waitFor('copy appearance dialog', () => evaluate('document.querySelector("#modal").open'));
    await evaluate(`[...document.querySelectorAll('#modal .appearance-copy-list button')]
      .find(node => node.textContent === ${JSON.stringify(target)}).click()`);
  }
  await button('Copy to…');
  await copy('Dashboard');
  assert.equal(await evaluate(`${accentInput}.value`), '#884466');
  assert.equal((await read()).ui.dashboard.colors.accent, '#3465a4');
  await button('Discard changes');
  await button('Copy from…');
  await copy('Editor fixture (preset)');
  assert.equal(await evaluate(`${accentInput}.value`), '#884466');
  await button('Discard changes');

  await dashboard.navigate(origin + '/ui/dashboard.html#css');
  await waitFor('custom CSS editor', () => evaluate("Boolean(document.querySelector('.editor-code-text'))"));
  function setCSS(source) {
    return evaluate(`(() => {
      const input = document.querySelector('.editor-code-text');
      input.value = ${JSON.stringify(source)};
      input.dispatchEvent(new Event('input', { bubbles: true }));
    })()`);
  }
  const sampleBackground = () => evaluate(`(() => {
    const sample = document.querySelector('.editor-iframe')?.contentDocument;
    const card = sample?.querySelector('.card');
    return card ? sample.defaultView.getComputedStyle(card).backgroundColor : null;
  })()`);
  const source = '.card { background-color: #004466; }';
  const permissionState = '(globalThis.browser ?? chrome).permissions.getAll()';
  const permissions = await evaluate(permissionState);
  await setCSS(source);
  await waitFor('sandboxed CSS sample', async () => (await sampleBackground()) === 'rgb(0, 68, 102)');
  await button('Save CSS');
  await waitFor('stored resource-free stylesheet', async () => (
    await read()).profiles.some(profile => profile.kind === 'global' && profile.css === source));
  assert.deepEqual(await evaluate(permissionState), permissions);
  await setCSS('.card { background-image: url("https://example.invalid/fixture.png"); }');
  await waitFor('CSS resource rejection', () => evaluate("document.querySelector('#css-validation-status')?.dataset.error === 'true'"));
  assert.notEqual(await sampleBackground(), 'rgb(0, 68, 102)');
  assert.equal(await evaluate("[...document.querySelectorAll('button')].find(button => button.textContent.trim() === 'Save CSS').disabled"), true);
}
