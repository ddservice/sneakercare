const THAI_MONTHS = [
  'มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน',
  'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม',
];

/** เลือกเดือน/ปีแยกกัน (ค่า value/onChange เป็น "YYYY-MM") รองรับจอมือถือเต็มความกว้าง */
export default function MonthPicker({
  value,
  onChange,
  yearsBack = 6,
}: {
  value: string; // "YYYY-MM"
  onChange: (next: string) => void;
  yearsBack?: number;
}) {
  const [yStr, mStr] = value.split('-');
  const y = Number(yStr) || new Date().getFullYear();
  const thisYear = new Date().getFullYear();
  const years = Array.from({ length: yearsBack + 1 }, (_, i) => thisYear - i);

  return (
    <div className="flex items-center gap-2 w-full sm:w-auto">
      <select
        aria-label="เลือกเดือน"
        className="flex-1 sm:w-40"
        value={mStr}
        onChange={(e) => onChange(`${yStr}-${e.target.value}`)}
      >
        {THAI_MONTHS.map((name, i) => {
          const mm = String(i + 1).padStart(2, '0');
          return <option key={mm} value={mm}>{name}</option>;
        })}
      </select>
      <select
        aria-label="เลือกปี"
        className="w-28 shrink-0"
        value={y}
        onChange={(e) => onChange(`${e.target.value}-${mStr}`)}
      >
        {years.map((yr) => <option key={yr} value={yr}>{yr}</option>)}
      </select>
    </div>
  );
}
