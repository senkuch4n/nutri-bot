/** x, y (px de diseño desde el centro), z, giro X, giro Y, giro Z, escala. */
export type Pose = readonly [x: number, y: number, z: number, rotateX: number, rotateY: number, rotateZ: number, scale: number];

export interface Track {
  /** La pose quieta en cada escena donde aparece. */
  at: Readonly<Record<number, Pose>>;
  /** Por dónde entra y por dónde sale. */
  from?: Pose;
  to?: Pose;
  /** Entrada propia de una escena, cuando no es la general. */
  enter?: Readonly<Record<number, Pose>>;
  /** Tramo de la transición que usa el movimiento, por escena de origen. */
  windows?: Readonly<Record<number, readonly [number, number]>>;
}

export type TrackName = "calendar" | "phone" | "payments" | "directory" | "record" | "plan" | "templates" | "designer" | "sheet" | "orb" | "answer" | "broadcast";

export interface PoseSet {
  tracks: Readonly<Record<TrackName, Track>>;
  /** Los celulares que reciben el aviso. */
  recipients: readonly Pose[];
}
