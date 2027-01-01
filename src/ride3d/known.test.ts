import { Known, unlisted, type Ways } from './known';

/** a graphics card that notes what it has to work out, and can't do anything with `bad` in it */
function card() {
  const made: string[] = [];
  /** the shaders it was given to read */
  const read: string[] = [];
  const pipeline = (d: GPURenderPipelineDescriptor) => {
    const { code } = d.vertex.module as unknown as { code: string };
    made.push(code);
    return { code };
  };
  const device = {
    createShaderModule: ({ code }: { code: string }) => (read.push(code), { code, getCompilationInfo: async () => `about ${code}` }),
    createBindGroupLayout: () => ({}),
    createPipelineLayout: () => ({}),
    createRenderPipeline: pipeline,
    createRenderPipelineAsync: async (d: GPURenderPipelineDescriptor) => {
      const made = pipeline(d);
      if (made.code.includes('bad')) throw new Error('no');
      return made;
    },
    pushErrorScope() {},
    popErrorScope: async () => null,
  } as unknown as GPUDevice;
  return { made, read, device, known: new Known(device) };
}

/** what three.js asks for: everything made anew each time */
function wanted(device: GPUDevice, code: string, { blend = false, told = 'buffer' } = {}): GPURenderPipelineDescriptor {
  const group = device.createBindGroupLayout({ entries: [{ binding: 0, visibility: 1, [told]: {} }] });
  return {
    layout: device.createPipelineLayout({ bindGroupLayouts: [group] }),
    vertex: { module: device.createShaderModule({ code }), buffers: [] },
    fragment: { module: device.createShaderModule({ code: `${code} pixels` }), targets: [{ format: 'rgba8unorm', ...(blend && { blend: { color: {}, alpha: {} } }) }] },
    primitive: { topology: 'triangle-list' },
  };
}

it('works out each way to draw once, whoever asks', async () => {
  const { made, device } = card();
  const one = await device.createRenderPipelineAsync(wanted(device, 'house'));
  expect(await device.createRenderPipelineAsync(wanted(device, 'house'))).toBe(one);
  expect(device.createRenderPipeline(wanted(device, 'house'))).toBe(one);
  expect(made).toEqual(['house']);
  // anything about it that's different makes it another
  await device.createRenderPipelineAsync(wanted(device, 'house', { blend: true }));
  await device.createRenderPipelineAsync(wanted(device, 'house', { told: 'texture' }));
  await device.createRenderPipelineAsync(wanted(device, 'tree'));
  expect(made).toEqual(['house', 'house', 'house', 'tree']);
});

it('has the card read a shader only when it is to draw with it, and keeps nothing of that', async () => {
  vi.useFakeTimers();
  onTestFinished(() => void vi.useRealTimers());
  const { read, device } = card();
  const module = device.createShaderModule({ code: 'house' });
  expect(device.createShaderModule({ code: 'house' })).toBe(module);
  expect(read).toEqual([]);
  // several ways to draw may be worked out from it, one soon after the other
  await device.createRenderPipelineAsync(wanted(device, 'house'));
  vi.advanceTimersByTime(3000);
  device.createRenderPipeline(wanted(device, 'house', { blend: true }));
  vi.advanceTimersByTime(3000);
  await device.createRenderPipelineAsync(wanted(device, 'house', { told: 'texture' }));
  expect(read).toEqual(['house', 'house pixels']);
  vi.advanceTimersByTime(6000);
  // it's no trouble to read it again
  await device.createRenderPipelineAsync(wanted(device, 'house', { blend: true, told: 'texture' }));
  expect(read).toEqual(['house', 'house pixels', 'house', 'house pixels']);
  // three.js asks for this when a shader is no good
  expect(await module.getCompilationInfo()).toBe('about house');
});

it('tries again what went wrong', async () => {
  const { made, device } = card();
  for (let i = 0; i < 2; i++) await expect(device.createRenderPipelineAsync(wanted(device, 'bad'))).rejects.toThrow();
  expect(made).toEqual(['bad', 'bad']);
});

/** what one card was asked for, as it comes from the server */
async function listOf(...codes: string[]): Promise<Ways> {
  const { device, known } = card();
  for (const c of codes) device.createRenderPipeline(wanted(device, c));
  return JSON.parse(JSON.stringify(known.all)) as Ways;
}

it('goes through a list ahead, so all in there is known once it is asked for', async () => {
  const { made, device, known } = card();
  await known.ahead(await listOf('house', 'bad', 'tree', 'house'));
  expect(made).toEqual(['house', 'bad', 'tree']);
  const now = device.createRenderPipeline(wanted(device, 'tree'));
  expect(now).toBe(await device.createRenderPipelineAsync(wanted(device, 'tree')));
  await device.createRenderPipelineAsync(wanted(device, 'house'));
  expect(made).toHaveLength(3);
});

it('stops when it is told to', async () => {
  const { made, known } = card();
  let asked = 0;
  await known.ahead(await listOf('a', 'b', 'c', 'd', 'e', 'f'), () => ++asked > 3);
  expect(made.length).toBeLessThan(6);
});

/** a card that's only done with something once it's told to be: `waiting` is what it has been asked for so far */
function heldCard() {
  const { device, known } = card();
  const waiting: (() => void)[] = [];
  const make = device.createRenderPipelineAsync.bind(device);
  device.createRenderPipelineAsync = async (d) => {
    await new Promise<void>((done) => waiting.push(done));
    return make(d);
  };
  /** it's done with the first so many */
  const done = async (n: number) => {
    for (const one of waiting.slice(0, n)) one();
    for (let i = 0; i < 20; i++) await Promise.resolve();
  };
  return { known, waiting, done };
}

it('does more of it at a time once there is a hurry', async () => {
  const { known, waiting, done } = heldCard();
  let atOnce: number | undefined;
  const all = known.ahead(await listOf('a', 'b', 'c', 'd', 'e', 'f', 'g'), undefined, () => atOnce);
  await done(0);
  expect(waiting).toHaveLength(1);
  await done(1);
  expect(waiting).toHaveLength(2);
  atOnce = 4;
  await done(2);
  expect(waiting).toHaveLength(6);
  await done(6);
  await done(7);
  await all;
  expect(waiting).toHaveLength(7);
});

it('makes nobody wait for what only some need: that comes after the rest, one by one', async () => {
  const { known, waiting, done } = heldCard();
  let needed = false;
  const ahead = known.ahead({ ...(await listOf('a', 'b', 'c', 'd', 'e')), always: 2 }, undefined, () => 8);
  void ahead.then(() => (needed = true));
  await done(1);
  expect(waiting).toHaveLength(2);
  expect(needed).toBe(false);
  await done(2);
  expect(needed).toBe(true);
  for (let n = 3; n <= 5; n++) {
    expect(waiting).toHaveLength(n);
    await done(n);
  }
  await (await ahead).others;
  expect(waiting).toHaveLength(5);
});

/** a card that takes so long (ms) for each: on the side, or with whatever else it's asked waiting until that's done */
function slowCard(aside: boolean, each = 60) {
  vi.useFakeTimers();
  onTestFinished(() => void vi.useRealTimers());
  const { made, device, known } = card();
  const at = (t: number) => new Promise<void>((done) => setTimeout(done, t - performance.now()));
  const make = device.createRenderPipelineAsync.bind(device);
  let [now, most, free] = [0, 0, 0];
  device.createRenderPipelineAsync = async (d) => {
    most = Math.max(most, ++now);
    free = (aside ? performance.now() : Math.max(free, performance.now())) + each;
    await at(free);
    now--;
    return make(d);
  };
  device.popErrorScope = async () => at(aside ? performance.now() + 1 : free).then(() => null);
  const quiet = vi.fn(async () => {});
  /** how many were asked for at the same time, and how often it waited for some quiet */
  const go = async (ways: Ways, atOnce?: number) => {
    const all = known.ahead(ways, undefined, () => atOnce, quiet);
    await vi.runAllTimersAsync();
    await all;
    return { made: made.length, most, quiet: quiet.mock.calls.length };
  };
  return go;
}

it('asks for a few at a time if the card does them on the side, as it finds out with the first', async () => {
  const list = await listOf(...'abcdefghij');
  expect(await slowCard(true)(list)).toEqual({ made: 10, most: 4, quiet: 1 });
});

it('goes one by one where all else has to wait meanwhile, whenever there is time for one', async () => {
  const list = await listOf(...'abcdefghij');
  expect(await slowCard(false)(list)).toEqual({ made: 10, most: 1, quiet: 10 });
  // these were there from before: some are done in no time
  expect(await slowCard(false, 1)(list)).toEqual({ made: 10, most: 1, quiet: 2 });
});

it('waits for nothing while someone is waiting for them', async () => {
  const list = await listOf(...'abcdefghij');
  for (const aside of [true, false]) expect(await slowCard(aside)(list, 8)).toEqual({ made: 10, most: 8, quiet: 0 });
});

it('says what was asked for that isn’t in the list, and where it’s different', async () => {
  const asked = async (...all: [code: string, how?: Parameters<typeof wanted>[2]][]) => {
    const { device, known } = card();
    for (const [code, how] of all) await device.createRenderPipelineAsync(wanted(device, code, how));
    return known.all;
  };
  const list = await asked(['house\nclock\nsky'], ['tree']);
  // the numbers they go by needn't be the same
  expect(unlisted(await asked(['tree'], ['house\nclock\nsky']), list)).toEqual([]);
  // what two shaders are told can be the same, but in another order
  expect(unlisted(await asked(['tree'], ['house\nsky\nclock']), list)).toEqual(['line 2 of its shader is "sky", where it\'s "clock" in there']);
  expect(unlisted(await asked(['tree', { blend: true }]), list)).toEqual(['its shaders are in there, but not to draw with them like that']);
});
