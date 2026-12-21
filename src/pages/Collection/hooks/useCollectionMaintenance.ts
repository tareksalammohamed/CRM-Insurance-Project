import { useCallback } from 'react';

// الإلغاء التلقائي للوثائق المتأخرة يتم من pg_cron يوميًا الساعة 00:00 UTC (02:00 القاهرة شتاءً و03:00 صيفًا).
// فتح صفحة التحصيل يظل قراءة فقط ولا يشغّل عملية كتابة عامة على كل الوثائق.
export function useCollectionMaintenance(_userId: string | undefined) {
  return useCallback(() => Promise.resolve(), []);
}
