import { Known, type Ways } from './known';

/** a graphics card that notes what it has to work out, and can't do anything with `bad` in it */
function card() {
  const made: string[] = [];
  const pipeline = (d: GPURenderPipelineDescriptor) => {
    const { code } = d.vertex.module as unknown as { code: string };
    made.push(code);
    return { code };
  };
  const device = {
    createShaderModule: ({ code }: { code: string }) => ({ code }),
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
  return { made, device, known: new Known(device) };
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
