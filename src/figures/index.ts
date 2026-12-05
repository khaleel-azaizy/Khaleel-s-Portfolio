import { attention } from './attention'
import { classifier } from './classifier'
import { habits } from './habits'
import type { FigureSpec } from './kit'
import { kmeans } from './kmeans'
import { transfer } from './transfer'
import { travel } from './travel'
import { vitals } from './vitals'

/** The running figures, by project number. Projects 01 and 02 have real
 *  screenshots and need none. */
export const figures: Record<string, FigureSpec> = {
  '03': habits,
  '04': travel,
  '05': classifier,
  '06': vitals,
  '07': transfer,
  '08': kmeans,
  '09': attention,
}
