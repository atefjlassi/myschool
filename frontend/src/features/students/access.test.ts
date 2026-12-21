// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { establishmentsWithRole, WRITE_ROLES } from './access';

const E1 = { id: 'e1', nameFr: 'École', roles: ['SECRETARY' as const] };
const E2 = { id: 'e2', nameFr: 'Lycée', roles: ['ACCOUNTANT' as const] };
const E3 = { id: 'e3', nameFr: 'Collège', roles: ['OWNER' as const, 'TEACHER' as const] };

describe('establishmentsWithRole (review #6, /me.establishments[].roles)', () => {
  it('registration offers only establishments with OWNER, DIRECTOR or SECRETARY', () => {
    expect(establishmentsWithRole([E1, E2, E3], WRITE_ROLES).map((e) => e.id)).toEqual([
      'e1',
      'e3',
    ]);
  });

  it("change of establishment targets the owner's establishments only", () => {
    expect(establishmentsWithRole([E1, E2, E3], ['OWNER']).map((e) => e.id)).toEqual(['e3']);
    expect(establishmentsWithRole([E2], WRITE_ROLES)).toEqual([]);
  });
});
