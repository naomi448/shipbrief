/**
 * Forge function entry points. The manifest's `function` modules point here
 * (handler: index.<name>). This file only wires the real platform adapter
 * into the action handlers — all logic lives in actions.js and src/lib/.
 */
import { createActions } from './actions.js';
import * as platform from './platform.js';

const actions = createActions(platform);

export const getReleaseIssues = actions.getReleaseIssues;
export const getOpenPullRequests = actions.getOpenPullRequests;
export const searchDecisionPages = actions.searchDecisionPages;
export const buildReleaseBrief = actions.buildReleaseBrief;
