import { describe, expect, it } from 'vitest';
import { isUiFeatureVisible } from './uiPermissions';

describe('isUiFeatureVisible', () => {
  const perms = new Map<string, boolean>([
    ['co-admin:tab_settings', true],
    ['co-admin:card_data_purge', false],
    ['co-admin:card_user_mgmt', true], // ต้องถูกบล็อกแม้ DB มีค่า true เพราะสงวนไว้เฉพาะ admin
    ['manager:inv_card_suppliers', true],
    ['manager:inv_card_adjustment', false],
    ['manager:inv_cost_col_head', false],
  ]);

  it('always allows admin regardless of map entries', () => {
    expect(isUiFeatureVisible('admin', perms, 'card_user_mgmt')).toBe(true);
    expect(isUiFeatureVisible('admin', new Map(), 'card_data_purge')).toBe(true);
  });

  it('always blocks card_user_mgmt for non-admin roles', () => {
    expect(isUiFeatureVisible('co-admin', perms, 'card_user_mgmt')).toBe(false);
    expect(isUiFeatureVisible('manager', perms, 'card_user_mgmt')).toBe(false);
    expect(isUiFeatureVisible('staff', perms, 'card_user_mgmt')).toBe(false);
  });

  it('reads co-admin visibility from map and falls back safely when missing', () => {
    expect(isUiFeatureVisible('co-admin', perms, 'tab_settings')).toBe(true);
    expect(isUiFeatureVisible('co-admin', perms, 'card_data_purge')).toBe(false);
    expect(isUiFeatureVisible('co-admin', perms, 'inv_card_stock_in')).toBe(true); // fallback = canManageStock
  });

  it('treats deprecated staff role identically to manager', () => {
    expect(isUiFeatureVisible('manager', perms, 'inv_card_suppliers')).toBe(true);
    expect(isUiFeatureVisible('staff', perms, 'inv_card_suppliers')).toBe(true);
    expect(isUiFeatureVisible('manager', perms, 'inv_card_adjustment')).toBe(false);
    expect(isUiFeatureVisible('staff', perms, 'inv_card_adjustment')).toBe(false);
  });

  it('returns false when role is undefined', () => {
    expect(isUiFeatureVisible(undefined, perms, 'tab_settings')).toBe(false);
  });
});
