export function relativeTime(iso: string, mode: 'compact' | 'spanish' = 'compact'): string {
  const seconds = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (mode === 'spanish') {
    if (seconds < 60) return 'ahora';
    const units: [Intl.RelativeTimeFormatUnit, number][] = [['year',31536000],['month',2592000],['week',604800],['day',86400],['hour',3600],['minute',60]];
    const [unit,size] = units.find(([,size]) => seconds >= size) ?? units[units.length - 1];
    return new Intl.RelativeTimeFormat('es', { numeric: 'always' }).format(-Math.floor(seconds / size), unit);
  }
  const minutes = Math.max(0, Math.floor(seconds / 60));
  if (minutes < 60) return `hace ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `hace ${hours} h`;
  return `hace ${Math.floor(hours / 24)} d?as`;
}
