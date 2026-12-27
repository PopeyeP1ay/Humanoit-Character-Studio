// Who follows the body. One at a time, and the choice holds for videos and camera.
// Every key but `landmarks` is the package that runs it.
import {pref,setPref} from '../preferences.js'
export const engines={instant:'RGB MoCap',instantFine:'RGB MoCap high accuracy',landmarks:'MediaPipe'}
export const engineChoices=[['instant',engines.instant],['instantFine',engines.instantFine+' (noncommercial)'],['landmarks',engines.landmarks]]
export const savedEngine=()=>{const v=pref('body-tracking','instant');return Object.hasOwn(engines,v)?v:'instant'}
export const saveEngine=value=>{setPref('body-tracking',value);return value}
