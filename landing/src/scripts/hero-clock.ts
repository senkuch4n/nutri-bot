import { clamp, spring } from "./math.ts";

const DELAY = 0.34;
const FLIGHT = 1.02;

/** El tiempo del hero: el vuelo de la respuesta, el scroll del chat y los turnos que hacen lugar. */
export class HeroClock {
  /** 0 en el chat, 1 en la agenda. */
  flight = 0;
  /** Scroll del chat, en px. */
  chat = 0;
  /** Cuánto se corrieron los turnos que ya estaban. */
  shift = 0;
  /** Rebote al aterrizar. */
  bounce = 0;

  private elapsed: number | null = null;
  private sinceLanding: number | null = null;
  private chatVelocity = 0;
  private chatTarget = 0;
  private shiftVelocity = 0;
  private shiftTarget = 0;

  get playing(): boolean {
    return this.elapsed !== null;
  }

  /** Sale la respuesta elegida; `chatStep` es lo que sube el chat para mostrarla. */
  start(chatStep: number): void {
    this.elapsed = 0;
    this.sinceLanding = null;
    this.flight = 0.0001;
    this.bounce = 0;
    this.chat = this.chatVelocity = this.shift = this.shiftVelocity = this.shiftTarget = 0;
    this.chatTarget = chatStep;
  }

  /** Deja el turno agendado sin animar: carga con scroll, o cambio de tamaño. */
  settle(chatTail: number): void {
    this.elapsed = this.sinceLanding = null;
    this.flight = this.shift = this.shiftTarget = 1;
    this.bounce = this.chatVelocity = this.shiftVelocity = 0;
    this.chat = this.chatTarget = chatTail;
  }

  step(dt: number, scene: number, chatTail: number): { busy: boolean; landed: boolean } {
    const leftHero = scene > 0.03;
    let busy = false;
    let landed = false;
    if (this.elapsed !== null) {
      busy = true;
      // Si la persona sigue bajando, el vuelo se apura para no quedar atrás de la escena.
      this.elapsed += dt * (leftHero ? 4 : 1);
      this.flight = Math.max(0.0001, clamp((this.elapsed - DELAY) / FLIGHT));
      if (this.elapsed > DELAY + FLIGHT * 0.45) this.shiftTarget = 1;
      if (this.flight >= 1) {
        this.elapsed = null;
        this.sinceLanding = 0;
        this.chatTarget = chatTail;
        landed = true;
      }
    } else if (leftHero && this.flight < 1) {
      this.flight = this.shiftTarget = 1;
      this.chatTarget = chatTail;
    }
    if (this.sinceLanding !== null) {
      busy = true;
      this.sinceLanding += dt;
      this.bounce = Math.exp(-this.sinceLanding * 6) * Math.cos(this.sinceLanding * 13);
      if (this.sinceLanding > 1) {
        this.sinceLanding = null;
        this.bounce = 0;
      }
    }
    for (let half = 0; half < 2; half++) {
      [this.chat, this.chatVelocity] = spring(this.chat, this.chatVelocity, this.chatTarget, dt / 2, 0.42, 1);
      [this.shift, this.shiftVelocity] = spring(this.shift, this.shiftVelocity, this.shiftTarget, dt / 2, 0.4, 0.82);
    }
    const chatMoving = Math.abs(this.chat - this.chatTarget) + Math.abs(this.chatVelocity) > 0.1;
    const shiftMoving = Math.abs(this.shift - this.shiftTarget) + Math.abs(this.shiftVelocity) > 0.004;
    if (chatMoving || shiftMoving) return { busy: true, landed };
    this.chat = this.chatTarget;
    this.shift = this.shiftTarget;
    return { busy, landed };
  }
}
