import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '../supabase';
import {
  DEFAULT_SERVICE_CATALOG,
  isServiceCategory,
  type ServicePreset,
} from '../serviceCatalog';

export interface BizSettings {
  name: string;
  phone: string;
  address: string;
  tax_id: string;
  logo_url: string;
  price_s: number;
  price_m: number;
  price_l: number;
  price_xl: number;
  service_catalog: ServicePreset[];
}

const KEY = ['sc_settings_biz'];

function parseCatalog(raw: string | undefined): ServicePreset[] {
  if (!raw) return DEFAULT_SERVICE_CATALOG;
  try {
    const arr = JSON.parse(raw);
    if (!Array.isArray(arr) || !arr.length) return DEFAULT_SERVICE_CATALOG;
    return arr
      .filter((x): x is Record<string, unknown> => Boolean(x && typeof x === 'object' && typeof (x as Record<string, unknown>).name === 'string'))
      .map((x, idx) => ({
        id: typeof x.id === 'string' && x.id ? x.id : `svc_${idx}`,
        category: isServiceCategory(x.category) ? x.category : 'brandname',
        name: String(x.name).trim(),
        price: Math.max(Number(x.price) || 0, 0),
      }))
      .filter((x) => x.name.length > 0);
  } catch {
    return DEFAULT_SERVICE_CATALOG;
  }
}

export function useBizSettings() {
  return useQuery({
    queryKey: KEY,
    queryFn: async () => {
      const { data, error } = await supabase.from('sc_settings').select('key, value');
      if (error) throw error;
      const map = new Map((data || []).map((r) => [r.key, r.value as string]));
      const settings: BizSettings = {
        name: map.get('name') || 'DD Care Studio',
        phone: map.get('phone') || '',
        address: map.get('address') || '',
        tax_id: map.get('tax_id') || '',
        logo_url: map.get('logo_url') || '',
        price_s: Number(map.get('price_s')) || 200,
        price_m: Number(map.get('price_m')) || 400,
        price_l: Number(map.get('price_l')) || 600,
        price_xl: Number(map.get('price_xl')) || 800,
        service_catalog: parseCatalog(map.get('service_catalog_json')),
      };
      return settings;
    },
  });
}

export function useSaveSettings() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (values: Record<string, string | number>) => {
      const rows = Object.entries(values).map(([key, value]) => ({ key, value: String(value) }));
      const { error } = await supabase.from('sc_settings').upsert(rows, { onConflict: 'key' });
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: KEY }),
  });
}
