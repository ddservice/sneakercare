import type { ComponentType, SVGProps } from 'react';

export interface SubTabDef<K extends string> {
  key: K;
  label: string;
  Icon: ComponentType<SVGProps<SVGSVGElement>>;
  badge?: number;
}

/** แท็บย่อยแบบ scrollable pill strip พร้อม fade-edge บอกว่าเลื่อนซ้าย-ขวาได้บนมือถือ */
export default function SubTabs<K extends string>({
  tabs,
  active,
  onChange,
}: {
  tabs: SubTabDef<K>[];
  active: K;
  onChange: (key: K) => void;
}) {
  return (
    <div className="subtabs-wrap">
      <div className="subtabs" role="tablist">
        {tabs.map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={active === t.key}
            className={'subtab' + (active === t.key ? ' on' : '')}
            onClick={() => onChange(t.key)}
          >
            <t.Icon width={16} height={16} className="shrink-0" />
            <span>{t.label}</span>
            {t.badge !== undefined && t.badge > 0 && (
              <span className="subtab-badge num">{t.badge}</span>
            )}
          </button>
        ))}
      </div>
    </div>
  );
}
