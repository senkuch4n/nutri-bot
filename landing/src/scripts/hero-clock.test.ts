import { describe, expect, it } from "vitest";
import { HeroClock } from "./hero-clock.ts";

const TAIL = 200;
function run(clock: HeroClock, seconds: number, scene = 0) {
  let landings = 0;
  for (let t = 0; t < seconds; t += 0.016) if (clock.step(0.016, scene, TAIL).landed) landings++;
  return landings;
}

describe("reloj del hero", () => {
  it("arranca con el chat quieto y sin vuelo", () => {
    const clock = new HeroClock();
    expect(clock.step(0.016, 0, TAIL)).toEqual({ busy: false, landed: false });
    expect([clock.flight, clock.chat, clock.shift]).toEqual([0, 0, 0]);
  });

  it("elegir un horario vuela, aterriza una sola vez y se aquieta", () => {
    const clock = new HeroClock();
    clock.start(55);
    expect(run(clock, 0.6)).toBe(0);
    expect(clock.flight).toBeGreaterThan(0);
    expect(clock.flight).toBeLessThan(1);
    expect(run(clock, 4)).toBe(1);
    expect([clock.flight, clock.chat, clock.shift, clock.bounce]).toEqual([1, TAIL, 1, 0]);
    expect(clock.step(0.016, 0, TAIL).busy).toBe(false);
  });

  it("elegir de nuevo en pleno vuelo reinicia sin esperar", () => {
    const clock = new HeroClock();
    clock.start(55);
    run(clock, 0.9);
    clock.start(55);
    expect(clock.flight).toBeLessThan(0.001);
    expect(run(clock, 4)).toBe(1);
  });

  it("bajar sin elegir deja el turno agendado", () => {
    const clock = new HeroClock();
    expect(clock.step(0.016, 0.5, TAIL).landed).toBe(false);
    expect(clock.flight).toBe(1);
  });
});
