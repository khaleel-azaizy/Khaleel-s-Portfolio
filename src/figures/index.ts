import { attention } from './attention'
import { classifier } from './classifier'
import { habits } from './habits'
import type { FigureSpec } from './kit'
import { kmeans } from './kmeans'
import { transfer } from './transfer'
import { travel } from './travel'
import { vitals } from './vitals'

/** The running figures, by project number. Projects 01 to 03 have real
 *  screenshots and need none. */
export const figures: Record<string, FigureSpec> = {
  '04': habits,
  '05': travel,
  '06': classifier,
  '07': vitals,
  '08': transfer,
  '09': kmeans,
  '10': attention,
}
