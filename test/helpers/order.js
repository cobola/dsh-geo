/**
 * The repair-list ordering contract, asserted in one place.
 *
 * Any change to `orderActions` must keep this true: the list follows the
 * measured impact, which is the number the score is made of. Cost and root
 * cause may only break ties, so a weight-25 fix can never sit above a
 * weight-75 fix and leave the reader guessing why.
 */

import assert from 'node:assert/strict';

export const EFFORT_RANK = { trivial: 0, moderate: 1, architectural: 2 };

/**
 * @param {Array<object>} actions - ordered actions with impact/effort/rootCause/ruleId.
 */
export function assertActionOrder(actions) {
  const groupSize = new Map();
  for (const action of actions) {
    groupSize.set(action.rootCause, (groupSize.get(action.rootCause) ?? 0) + 1);
  }

  for (let index = 1; index < actions.length; index += 1) {
    const previous = actions[index - 1];
    const current = actions[index];
    const where = `${index}: ${previous.ruleId}(impact ${previous.impact}) before ${current.ruleId}(impact ${current.impact})`;

    if (previous.impact !== current.impact) {
      assert.ok(previous.impact > current.impact, `impact must be descending — ${where}`);
      continue;
    }
    const previousRank = EFFORT_RANK[previous.effort];
    const currentRank = EFFORT_RANK[current.effort];
    if (previousRank !== currentRank) {
      assert.ok(previousRank < currentRank, `equal impact: cheaper fix first — ${where}`);
      continue;
    }
    const previousGroup = groupSize.get(previous.rootCause);
    const currentGroup = groupSize.get(current.rootCause);
    if (previousGroup !== currentGroup) {
      assert.ok(previousGroup > currentGroup, `equal impact and cost: larger root-cause group first — ${where}`);
      continue;
    }
    assert.ok(previous.ruleId < current.ruleId, `otherwise rule id ascending — ${where}`);
  }
}
