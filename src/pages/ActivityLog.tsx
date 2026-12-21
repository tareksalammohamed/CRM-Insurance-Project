import { PageHeader } from '../components/layout/PageHeader';
import { FilterPicker } from '../components/forms/FilterPicker';
import { SearchInput } from '../components/forms/SearchInput';
import { useCallback, useState, useEffect, useRef } from 'react';
import { useAuth } from '../hooks/useAuth';
import { supabase, type ActivityLog as ActivityLogEntry, type ActionType } from '../lib/supabase';
import { dalRead } from '../lib/dataAccessLayer';
import { useReconnectRefetch } from '../hooks/useReconnectRefetch';
import {
  History,
  User,
  FileText,
  Settings,
  LogIn,
  LogOut,
  UserPlus,
  UserCheck,
  UserX,
  FilePlus,
  Pause,
  Play,
  XCircle,
  DollarSign,
  Lock,
  Unlock,
  Shield
} from 'lucide-react';
import { format } from 'date-fns';
import { Pagination } from '../components/ui/Pagination';

const ACTION_FILTER_OPTIONS = [
  {"value": "all", "label": "جميع العمليات"},
  {"value": "user_create", "label": "إنشاء مستخدم", "group": "المستخدمون"},
  {"value": "user_update", "label": "تعديل مستخدم", "group": "المستخدمون"},
  {"value": "user_disable", "label": "تعطيل مستخدم", "group": "المستخدمون"},
  {"value": "user_enable", "label": "تفعيل مستخدم", "group": "المستخدمون"},
  {"value": "customer_create", "label": "إنشاء عميل", "group": "العملاء"},
  {"value": "customer_update", "label": "تعديل عميل", "group": "العملاء"},
  {"value": "customer_delete", "label": "حذف عميل", "group": "العملاء"},
  {"value": "policy_create", "label": "إصدار وثيقة", "group": "الوثائق"},
  {"value": "policy_update", "label": "تعديل وثيقة", "group": "الوثائق"},
  {"value": "policy_suspend", "label": "إيقاف وثيقة", "group": "الوثائق"},
  {"value": "policy_cancel", "label": "إلغاء وثيقة", "group": "الوثائق"},
  {"value": "payment_create", "label": "تسجيل سداد", "group": "السداد"},
  {"value": "payment_cancel", "label": "إلغاء سداد", "group": "السداد"},
  {"value": "year2_payment_create", "label": "تحصيل سنة ثانية", "group": "تحصيل السنة الثانية"},
  {"value": "year2_payment_cancel", "label": "إلغاء تحصيل سنة ثانية", "group": "تحصيل السنة الثانية"},
  {"value": "policy_delete", "label": "حذف وثيقة", "group": "الوثائق"},
  {"value": "policy_auto_cancel", "label": "إلغاء تلقائي لوثيقة", "group": "الوثائق"},
  {"value": "backup_export", "label": "تصدير نسخة احتياطية", "group": "النظام"},
  {"value": "message_delete_all", "label": "حذف الرسائل القديمة", "group": "النظام"},
  {"value": "ai_settings_update", "label": "تعديل إعدادات الذكاء الاصطناعي", "group": "الذكاء الاصطناعي"},
  {"value": "ai_provider_update", "label": "تعديل مزود الذكاء الاصطناعي", "group": "الذكاء الاصطناعي"},
  {"value": "ai_provider_test", "label": "اختبار مزود الذكاء الاصطناعي", "group": "الذكاء الاصطناعي"},
  {"value": "month_close", "label": "تقفيل شهر", "group": "التقفيل"},
  {"value": "month_open", "label": "فتح شهر", "group": "التقفيل"},
];

const ACTION_CONFIG: Record<ActionType, { label: string; icon: any; color: string }> = {
  login: { label: 'تسجيل دخول', icon: LogIn, color: 'text-info-600 bg-info-100' },
  logout: { label: 'تسجيل خروج', icon: LogOut, color: 'text-secondary-600 bg-secondary-100' },
  user_create: { label: 'إنشاء مستخدم', icon: UserPlus, color: 'text-success-600 bg-success-100' },
  user_update: { label: 'تعديل مستخدم', icon: UserCheck, color: 'text-warning-600 bg-warning-100' },
  user_delete: { label: 'حذف مستخدم', icon: UserX, color: 'text-error-600 bg-error-100' },
  user_transfer: { label: 'نقل مستخدم', icon: User, color: 'text-info-600 bg-info-100' },
  user_disable: { label: 'تعطيل مستخدم', icon: UserX, color: 'text-error-600 bg-error-100' },
  user_enable: { label: 'تفعيل مستخدم', icon: UserCheck, color: 'text-success-600 bg-success-100' },
  customer_create: { label: 'إنشاء عميل', icon: UserPlus, color: 'text-success-600 bg-success-100' },
  customer_update: { label: 'تعديل عميل', icon: UserCheck, color: 'text-warning-600 bg-warning-100' },
  customer_delete: { label: 'حذف عميل', icon: UserX, color: 'text-error-600 bg-error-100' },
  policy_create: { label: 'إصدار وثيقة', icon: FilePlus, color: 'text-success-600 bg-success-100' },
  policy_update: { label: 'تعديل وثيقة', icon: FileText, color: 'text-warning-600 bg-warning-100' },
  policy_suspend: { label: 'إيقاف وثيقة', icon: Pause, color: 'text-warning-600 bg-warning-100' },
  policy_reactivate: { label: 'إعادة تفعيل وثيقة', icon: Play, color: 'text-success-600 bg-success-100' },
  policy_cancel: { label: 'إلغاء وثيقة', icon: XCircle, color: 'text-error-600 bg-error-100' },
  payment_create: { label: 'تسجيل سداد', icon: DollarSign, color: 'text-success-600 bg-success-100' },
  payment_cancel: { label: 'إلغاء سداد', icon: XCircle, color: 'text-error-600 bg-error-100' },
  month_close: { label: 'تقفيل شهر', icon: Lock, color: 'text-primary-600 bg-primary-100' },
  month_open: { label: 'فتح شهر', icon: Unlock, color: 'text-warning-600 bg-warning-100' },
  settings_update: { label: 'تعديل إعدادات', icon: Settings, color: 'text-warning-600 bg-warning-100' },
  role_update: { label: 'تعديل صلاحية', icon: Shield, color: 'text-warning-600 bg-warning-100' },
  target_update: { label: 'تعديل تارجت', icon: DollarSign, color: 'text-warning-600 bg-warning-100' },
  year2_payment_create: { label: 'تحصيل سنة ثانية', icon: DollarSign, color: 'text-success-600 bg-success-100' },
  year2_payment_cancel: { label: 'إلغاء تحصيل سنة ثانية', icon: XCircle, color: 'text-error-600 bg-error-100' },
  policy_delete: { label: 'حذف وثيقة', icon: FileText, color: 'text-error-600 bg-error-100' },
  policy_auto_cancel: { label: 'إلغاء تلقائي لوثيقة', icon: XCircle, color: 'text-error-600 bg-error-100' },
  backup_export: { label: 'تصدير نسخة احتياطية', icon: History, color: 'text-info-600 bg-info-100' },
  message_delete_all: { label: 'حذف الرسائل القديمة', icon: History, color: 'text-secondary-600 bg-secondary-100' },
  ai_settings_update: { label: 'تعديل إعدادات الذكاء الاصطناعي', icon: Settings, color: 'text-warning-600 bg-warning-100' },
  ai_provider_update: { label: 'تعديل مزود الذكاء الاصطناعي', icon: Shield, color: 'text-warning-600 bg-warning-100' },
  ai_provider_test: { label: 'اختبار مزود الذكاء الاصطناعي', icon: Shield, color: 'text-info-600 bg-info-100' }
};

export function ActivityLog() {
  const { user } = useAuth();
  const [logs, setLogs] = useState<ActivityLogEntry[]>([]);
  const [loading, setLoading] = useState(true);
  // أول تحميل فقط (لسه مفيش بيانات) يستحق Skeleton كامل — تغيير
  // الفلتر/الصفحة/البحث بعد كده يحافظ على القائمة الحالية ظاهرة
  const isInitialLoading = loading && logs.length === 0;
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [searchQuery, setSearchQuery] = useState('');
  const [localSearch, setLocalSearch] = useState('');
  const [actionFilter, setActionFilter] = useState<ActionType | 'all'>('all');
  const pageSize = 20;

  // مرجع حي لآخر قيمة بحث مُطبَّقة — للمقارنة داخل الـdebounce فقط.
  const searchQueryRef = useRef(searchQuery);
  searchQueryRef.current = searchQuery;

  const loadLogs = useCallback(async () => {
    setLoading(true);
    try {
      const cacheKey = `activityLog:page:${page}:${searchQuery.trim()}:${actionFilter}`;
      const result = await dalRead(
        cacheKey,
        async () => {
          let query = supabase
            .from('activity_logs')
            .select('*, user:user_id(name, email)', { count: 'exact' })
            .order('created_at', { ascending: false });

          if (actionFilter !== 'all') {
            query = query.eq('action_type', actionFilter);
          }

          // ملحوظة: Supabase/PostgREST لا يدعم فلترة .or() على أعمدة من علاقة
          // متداخلة (user.name/email). سابقاً كان الكود يجيب صفحة واحدة بس
          // (range) ثم يفلترها محلياً بعد كده — وده غلط لأنه يفوّت أي نتيجة
          // في صفحات تانية وكمان عدد الصفحات (totalPages) بيفضل غير صحيح.
          // الحل: نجيب أولاً آي-ديهات المستخدمين المطابقين للاسم/الإيميل، ثم
          // نفلتر السجلات بيهم على مستوى الداتابيز قبل الترقيم.
          if (searchQuery.trim()) {
            const term = searchQuery.trim();
            const { data: matchedUsers } = await supabase
              .from('users')
              .select('id')
              .or(`name.ilike.%${term}%,email.ilike.%${term}%`);

            const userIds = (matchedUsers || []).map((u) => u.id);
            if (userIds.length === 0) {
              return { logs: [] as ActivityLogEntry[], totalPages: 1 };
            }
            query = query.in('user_id', userIds);
          }

          const from = (page - 1) * pageSize;
          const to = from + pageSize - 1;

          const { data, error, count } = await query.range(from, to);
          if (error) throw error;

          return {
            logs: (data as ActivityLogEntry[]) || [],
            totalPages: Math.ceil((count || 0) / pageSize),
          };
        },
        { emptyValue: { logs: [] as ActivityLogEntry[], totalPages: 1 } },
      );

      setLogs(result.data.logs);
      setTotalPages(result.data.totalPages);
    } catch (error) {
      console.error('Error loading logs:', error);
    } finally {
      setLoading(false);
    }
  }, [page, searchQuery, actionFilter]);

  // نفس شروط التحميل زي ما كانت: page/searchQuery/actionFilter بقت deps
  // للـuseCallback فوق، فأي تغيير فيها بيغيّر مرجع loadLogs ويعيد التحميل —
  // سلوك متطابق تمامًا مع القديم بدون تحذير.
  useEffect(() => {
    if (user) {
      loadLogs();
    }
  }, [user, loadLogs]);

  useReconnectRefetch(() => { if (user) loadLogs(); });

  // تأخير بسيط (debounce) لتقليل عدد طلبات البحث أثناء الكتابة.
  // المؤقت يعتمد على `localSearch` فقط — إضافة `searchQuery` كانت هتعيد
  // تشغيله لحظة تطبيق البحث نفسه فيتولّد مؤقت زيادة بلا داعٍ.
  useEffect(() => {
    const timer = setTimeout(() => {
      if (localSearch !== searchQueryRef.current) {
        setSearchQuery(localSearch);
        setPage(1);
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [localSearch]);

  const getActionConfig = (action: ActionType) => {
    return ACTION_CONFIG[action] || { label: action, icon: History, color: 'bg-secondary-100' };
  };

  return (
    <div className="workspace-page activity-log-page space-y-4 animate-fadeIn">
      <PageHeader title="سجل العمليات" subtitle="سجل جميع العمليات داخل النظام" />

      <div className="card">
        <div className="activity-log-filters">
          <SearchInput value={localSearch} onChange={setLocalSearch} placeholder="بحث باسم المستخدم..." />
          <label className="space-y-1 min-w-0"><span className="input-label">نوع العملية</span>
          <FilterPicker label="نوع العملية" value={actionFilter} onChange={value => { setActionFilter(value as ActionType | 'all'); setPage(1); }} options={ACTION_FILTER_OPTIONS} />
          </label>
        </div>

        {loading && !isInitialLoading && (
          <p className="text-xs text-secondary-400 flex items-center gap-1 mb-2">
            <span className="w-3 h-3 rounded-full border-2 border-secondary-300 border-t-primary-500 animate-spin" />
            <span>جارِ التحديث...</span>
          </p>
        )}
        {isInitialLoading ? (
          <div className="flex items-center justify-center h-48">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary-600"></div>
          </div>
        ) : logs.length === 0 ? (
          <div className="text-center py-12">
            <History className="w-16 h-16 text-secondary-300 mx-auto mb-4" />
            <p className="text-secondary-500">{searchQuery || actionFilter !== 'all' ? 'لا توجد عمليات تطابق البحث والفلاتر' : 'لا يوجد سجل عمليات'}</p>
            {(localSearch || actionFilter !== 'all') && <button type="button" className="btn btn-secondary mt-3" onClick={() => { setLocalSearch(''); setActionFilter('all'); setPage(1); }}>مسح البحث والتصفية</button>}
          </div>
        ) : (
          <>
            <div className="activity-timeline">
              {logs.map((log) => {
                const config = getActionConfig(log.action_type);
                const Icon = config.icon;
                return (
                  <div
                    key={log.id}
                    className="activity-event"
                  >
                    <div className={`activity-event-icon w-10 h-10 rounded-full flex items-center justify-center flex-shrink-0 ${config.color}`}>
                      <Icon className="w-5 h-5" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="activity-event-heading">
                        <p className="font-medium text-secondary-900">
                          {config.label}
                        </p>
                        <time dateTime={log.created_at} className="activity-event-time">
                          <span>{format(new Date(log.created_at), 'dd/MM/yyyy')}</span><span dir="ltr">{format(new Date(log.created_at), 'HH:mm')}</span>
                        </time>
                      </div>
                      <p className="text-sm text-secondary-600 mt-1">
                        بواسطة: {(log as any).user?.name || 'غير معروف'}
                      </p>
                      {log.entity_type && (
                        <p className="text-xs text-secondary-400 mt-1">
                          {({ policy: 'وثيقة', customer: 'عميل', installment: 'قسط', user: 'مستخدم', monthly_closing: 'إقفال شهري', payment: 'سداد', settings: 'إعدادات' } as Record<string, string>)[log.entity_type] ?? log.entity_type}
                          {log.entity_id && <bdi className="mr-1" title={log.entity_id}>{log.entity_id.slice(0, 8)}…</bdi>}
                        </p>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            <Pagination
              page={page}
              totalPages={totalPages}
              onPageChange={setPage}
              className="mt-4 pt-4 border-t border-secondary-200"
            />
          </>
        )}
      </div>
    </div>
  );
}
