import { z } from "zod";

export const runSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1).max(120),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  start: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/)
    .optional(),
  distanceKm: z.number().nonnegative(),
  movingSec: z.number().nonnegative().optional(),
  elapsedSec: z.number().nonnegative().optional(),
  climbM: z.number().optional(),
  heartRate: z.number().positive().optional(),
  polyline: z.string().min(4),
});

export const runsSchema = z.array(runSchema).max(3000);
