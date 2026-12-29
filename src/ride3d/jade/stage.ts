import { Kit } from '../kit';
import type { Stage, StageBase } from '../stage';
import type { JadeLand, SiteId } from './land';

/** what the parts of Jadewater's scenery are built with */
export type JadeStage = Stage<StageBase & { jade: JadeLand }>;

/** a part of it that moves, by the time in seconds and where the rider is */
export type Move = (time: number, x: number, z: number) => void;

/**
 * A site as its builder sees it: its middle, and `ry` to push a kit by, so that +z looks at the road. `at` is a spot on
 * it that way round, and `turn` the way someone there faces who'd face `a` in the kit. `floor`: all of it stands this far
 * over the leveled ground (m).
 */
export function yard({ o: { jade } }: JadeStage, id: SiteId, floor = 0) {
  const s = jade.sites[id];
  const y = s.y + floor;
  const side = Math.sign(s.out) || 1;
  const { x, z } = jade.from(id, 0, 0);
  const ry = Math.atan2(side * s.dz, -side * s.dx);
  const [cos, sin] = [Math.cos(ry), Math.sin(ry)];
  return {
    x,
    y,
    z,
    ry,
    along: s.along,
    deep: s.deep,
    at: (lx: number, lz: number, up = 0) => ({ x: x + lx * cos + lz * sin, y: y + up, z: z + lz * cos - lx * sin }),
    turn: (a: number) => ry + a,
  };
}

/** Two kits, for what's built and for what shines after dark (one and the same by day), and what puts them on the stage. */
export function kits(stage: JadeStage) {
  const k = new Kit();
  const g = stage.o.dusk ? new Kit() : k;
  return {
    k,
    g,
    /** in a frame of its own in both */
    in(at: { x: number; y: number; z: number }, ry: number, draw: () => void) {
      const both = new Set([k, g]);
      both.forEach((kit) => kit.push(at.x, at.y, at.z, ry));
      draw();
      both.forEach((kit) => kit.pop());
    },
    done(within?: { x: number; z: number; m: number }) {
      stage.put(k.build(stage.solid), { within });
      if (g !== k) stage.putLights(g.build(stage.glow));
    },
  };
}
