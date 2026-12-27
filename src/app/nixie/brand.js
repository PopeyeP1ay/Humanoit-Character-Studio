import {h} from '../ui.js'

// The feature series of this edition. The number of the editor it builds on is
// in package.json, and About shows both.
export const edition='3.0'
export const versionLabel=()=>h('small','pg-brand-version',edition)
export const editorName=()=>h('strong','pg-brand-name','Humanoit',versionLabel())
