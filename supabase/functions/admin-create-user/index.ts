// Edge Function: admin-create-user
//
// المشكلة التي يحلها هذا الملف:
// كانت صفحة Users.tsx تستخدم supabase.auth.signUp() من المتصفح مباشرة لإنشاء
// مستخدمين جدد. هذا يسبب مشكلتين خطيرتين:
//   1) signUp() يستبدل جلسة المستخدم الحالي (المدير) بجلسة المستخدم الجديد،
//      أي أن المدير كان "يخرج" من حسابه فجأة بعد إنشاء أي مستخدم.
//   2) trigger on_auth_user_created يُدرج تلقائياً صفاً في public.users،
//      فيتعارض مع أي إدراج يدوي لاحق من نفس الطلب (خطأ تكرار مفتاح أساسي).
//
// الحل: إنشاء المستخدم من جهة الخادم (Edge Function) باستخدام service_role
// و Admin API الرسمي لـ Supabase Auth. هذا لا يغيّر جلسة المتصفح للمستدعي،
// ولا يتعارض مع أي إدراج آخر لأن الـ trigger هو من يُدرج صف public.users
// تلقائياً بكل البيانات (role, manager_id, target, phone) من user_metadata.
//
// صلاحية الإنشاء (نظام هرمي — Hierarchy Scope):
//   - Group Leader          → Agent / Premium Agent فقط، داخل نطاقه.
//   - Supervisor             → Group Leader / Agent / Premium Agent داخل نطاقه.
//   - General Supervisor     → أي درجة أقل منه داخل نطاقه الإداري.
//   - Development Manager    → أي درجة أقل منه داخل نطاقه الإداري.
//   - Super Admin             → أي مستخدم بلا قيود.
//   - Agent / Premium Agent   → ممنوعون من إنشاء أي مستخدم.
//
// المدير المباشر (manager_id) لأي مستخدم جديد ممكن يكون أي درجة وظيفية أعلى
// (مش لازم الدرجة اللي فوق مباشرة بالظبط) طالما هو داخل النطاق الإداري
// للمستدعي. مثال: Agent ينفع يتحط تحت Group Leader أو Supervisor أو أعلى.

import { createClient } from "npm:@supabase/supabase-js@2.57.4";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

type UserRole =
  | "super_admin"
  | "development_manager"
  | "general_supervisor"
  | "supervisor"
  | "group_leader"
  | "agent"
  | "premium_agent";

// نفس ترتيب الدرجات المستخدم فى قاعدة البيانات (get_role_level) وفى الواجهة
const ROLE_LEVEL: Record<UserRole, number> = {
  super_admin: 1,
  development_manager: 2,
  general_supervisor: 3,
  supervisor: 4,
  group_leader: 5,
  agent: 6,
  premium_agent: 6,
};

// كل درجة، هل تحتاج مدير مباشر أصلاً؟ (Super Admin فقط لا يحتاج)
const NO_MANAGER_REQUIRED: UserRole[] = ["super_admin"];

const ALL_ROLES = Object.keys(ROLE_LEVEL) as UserRole[];
const UPPERCASE = "ABCDEFGHJKLMNPQRSTUVWXYZ";
const LOWERCASE = "abcdefghijkmnopqrstuvwxyz";
const DIGITS = "23456789";
const PASSWORD_LENGTH = 8;

function randomIndex(max: number): number {
  const limit = 0x100000000 - (0x100000000 % max);
  const values = new Uint32Array(1);
  do {
    crypto.getRandomValues(values);
  } while (values[0] >= limit);
  return values[0] % max;
}

function randomChar(alphabet: string): string {
  return alphabet[randomIndex(alphabet.length)];
}

function shuffle(chars: string[]): string {
  for (let i = chars.length - 1; i > 0; i -= 1) {
    const j = randomIndex(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join("");
}

function generateInitialPassword(): string {
  const alphabet = UPPERCASE + LOWERCASE + DIGITS;
  const chars = [
    randomChar(UPPERCASE),
    randomChar(LOWERCASE),
    randomChar(DIGITS),
  ];

  while (chars.length < PASSWORD_LENGTH) {
    chars.push(randomChar(alphabet));
  }

  return shuffle(chars);
}

async function sendWelcomeEmail(params: {
  to: string;
  name: string;
  password: string;
  userId: string;
}): Promise<void> {
  const relayUrl = Deno.env.get("GMAIL_RELAY_URL");
  const relaySecret = Deno.env.get("GMAIL_RELAY_SECRET");
  const loginUrl = Deno.env.get("APP_LOGIN_URL");

  if (!relayUrl || !relaySecret || !loginUrl) {
    throw new Error("إعدادات إرسال البريد غير مكتملة على الخادم");
  }

  const requestBody = JSON.stringify({
    secret: relaySecret,
    to: params.to,
    name: params.name,
    password: params.password,
    loginUrl,
    userId: params.userId,
  });
  const requestHeaders = { "Content-Type": "application/json" };

  // Apps Script executes doPost on the first request, then returns a 302 to
  // a result URL that only accepts GET. Follow that result URL with GET;
  // re-posting to it causes a 405 Method Not Allowed response.
  let response = await fetch(relayUrl, {
    method: "POST",
    headers: requestHeaders,
    body: requestBody,
    redirect: "manual",
  });

  for (let redirectCount = 0; redirectCount < 3 && [301, 302, 303, 307, 308].includes(response.status); redirectCount += 1) {
    const location = response.headers.get("location");
    if (!location) break;

    const nextUrl = new URL(location, relayUrl);
    if (
      nextUrl.protocol !== "https:" ||
      !["script.google.com", "script.googleusercontent.com"].includes(nextUrl.hostname)
    ) {
      throw new Error("إعادة توجيه غير آمنة من خدمة البريد");
    }

    response = await fetch(nextUrl.toString(), {
      method: "GET",
      redirect: "manual",
    });
  }

  const resultText = await response.text();
  if (!response.ok) {
    console.error("Gmail relay failed", response.status, resultText.slice(0, 500));
    throw new Error("تعذر إرسال بريد بيانات الدخول");
  }

  let result: { ok?: boolean };
  try {
    result = JSON.parse(resultText);
  } catch {
    throw new Error("استجابة غير صالحة من خدمة البريد");
  }

  if (!result.ok) {
    throw new Error("تعذر إرسال بريد بيانات الدخول");
  }
}

// الأدوار التي يحق لدرجة وظيفية معيّنة إنشاؤها
function getCreatableRoles(callerRole: UserRole): UserRole[] {
  if (callerRole === "super_admin") return ALL_ROLES;
  const callerLevel = ROLE_LEVEL[callerRole];
  return ALL_ROLES.filter((r) => ROLE_LEVEL[r] > callerLevel);
}

Deno.serve(async (req: Request) => {
  let stage = "request";

  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    stage = "load_config";
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const authHeader = req.headers.get("Authorization");

    if (!authHeader) {
      return new Response(
        JSON.stringify({ error: "غير مصرح: لا يوجد رمز دخول" }),
        { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // عميل بصلاحيات المستدعي نفسه، لمعرفة هويته والتحقق من صلاحيته
    const callerClient = createClient(supabaseUrl, serviceRoleKey, {
      global: { headers: { Authorization: authHeader } },
    });

    stage = "authenticate_caller";
    const { data: callerAuth, error: callerAuthError } = await callerClient.auth.getUser();
    if (callerAuthError || !callerAuth?.user) {
      return new Response(
        JSON.stringify({ error: "غير مصرح: جلسة غير صالحة" }),
        { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // عميل بصلاحيات service_role لتنفيذ العمليات الإدارية
    const adminClient = createClient(supabaseUrl, serviceRoleKey);

    stage = "load_caller_profile";
    const { data: callerProfile, error: callerProfileError } = await adminClient
      .from("users")
      .select("id, role, is_active, deleted_at")
      .eq("id", callerAuth.user.id)
      .maybeSingle();

    if (callerProfileError || !callerProfile || !callerProfile.is_active || callerProfile.deleted_at) {
      return new Response(
        JSON.stringify({ error: "تعذر التحقق من صلاحيات المستخدم" }),
        { status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const callerRole = callerProfile.role as UserRole;

    // Agent / Premium Agent ممنوعون تماماً من إنشاء أي مستخدم
    if (!(callerRole in ROLE_LEVEL) || ROLE_LEVEL[callerRole] >= ROLE_LEVEL["agent"]) {
      return new Response(
        JSON.stringify({ error: "غير مصرح: ليس لديك صلاحية لإنشاء مستخدمين" }),
        { status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    stage = "parse_request";
    const body = await req.json();
    const { email, name, role, phone, manager_id, target, branch_id, manager_assignment_group_id } = body;

    if (!email || !name || !role) {
      return new Response(
        JSON.stringify({ error: "البيانات المطلوبة: email, name, role" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    if (!(role in ROLE_LEVEL)) {
      return new Response(
        JSON.stringify({ error: "درجة وظيفية غير صحيحة" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const newRole = role as UserRole;

    // 1) هل يحق لهذه الدرجة الوظيفية (المستدعي) إنشاء الدرجة المطلوبة؟
    const creatableRoles = getCreatableRoles(callerRole);
    if (!creatableRoles.includes(newRole)) {
      return new Response(
        JSON.stringify({ error: "غير مصرح: لا يمكنك إنشاء مستخدم بهذه الدرجة الوظيفية" }),
        { status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // 2) التحقق من المدير المباشر (manager_id): إلزامي لكل الأدوار ما عدا super_admin
    const managerRequired = !NO_MANAGER_REQUIRED.includes(newRole);
    if (managerRequired && !manager_id) {
      return new Response(
        JSON.stringify({ error: "المدير المباشر مطلوب لهذه الدرجة الوظيفية" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    if (callerRole !== "super_admin" && manager_id) {
      // نطاق المستدعي الإداري (نفسه + كل من تحته فى الهيكل)
      stage = "resolve_scope";
      const { data: subtree, error: subtreeError } = await adminClient.rpc("get_user_subtree", {
        user_id: callerAuth.user.id,
      });

      if (subtreeError || !subtree) {
        return new Response(
          JSON.stringify({ error: "تعذر التحقق من النطاق الإداري" }),
          { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      if (!(subtree as string[]).includes(manager_id)) {
        return new Response(
          JSON.stringify({ error: "غير مصرح: يجب أن يكون المدير المباشر ضمن نطاقك الإداري" }),
          { status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }
    }

    // 3) التحقق أن درجة المدير المُختار أعلى فعلاً من درجة المستخدم الجديد
    //    (مش لازم الدرجة اللي فوق مباشرة بالظبط — أي درجة أعلى تصح،
    //    مثلاً Agent ينفع تحت Group Leader أو Supervisor أو أعلى)
    if (managerRequired && manager_id) {
      stage = "validate_manager";
      const { data: managerProfile, error: managerError } = await adminClient
        .from("users")
        .select("role")
        .eq("id", manager_id)
        .maybeSingle();

      if (managerError || !managerProfile) {
        return new Response(
          JSON.stringify({ error: "المدير المباشر المختار غير موجود" }),
          { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      const managerRole = managerProfile.role as UserRole;
      if (!(managerRole in ROLE_LEVEL) || ROLE_LEVEL[managerRole] >= ROLE_LEVEL[newRole]) {
        return new Response(
          JSON.stringify({ error: "المدير المباشر يجب أن يكون بدرجة وظيفية أعلى من الدرجة المطلوب إنشاؤها" }),
          { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }
    }

    // 4) تحديد تكليف المدير المباشر بدقة (وليس الفرع فقط).
    let resolvedBranchId: string | null = branch_id || null;
    let resolvedManagerAssignmentGroupId: string | null = manager_assignment_group_id || null;

    if (managerRequired && manager_id) {
      stage = "validate_manager_assignment";
      const currentMonth = new Date();
      const monthStart = new Date(Date.UTC(currentMonth.getUTCFullYear(), currentMonth.getUTCMonth(), 1)).toISOString().slice(0, 10);

      let assignmentQuery = adminClient
        .from("user_branch_roles")
        .select("assignment_group_id, branch_id, role, valid_from_month, valid_to_month, assignment_name")
        .eq("user_id", manager_id)
        .lte("valid_from_month", monthStart)
        .or(`valid_to_month.is.null,valid_to_month.gt.${monthStart}`);

      if (resolvedManagerAssignmentGroupId) {
        assignmentQuery = assignmentQuery.eq("assignment_group_id", resolvedManagerAssignmentGroupId);
      }

      const { data: managerAssignments, error: assignmentError } = await assignmentQuery;
      if (assignmentError) {
        return new Response(
          JSON.stringify({ error: "تعذر التحقق من التكليف الإداري للمدير المباشر" }),
          { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      const eligibleAssignments = (managerAssignments || []).filter((assignment) =>
        assignment.role in ROLE_LEVEL && ROLE_LEVEL[assignment.role as UserRole] < ROLE_LEVEL[newRole]
      );

      if (eligibleAssignments.length === 0) {
        return new Response(
          JSON.stringify({ error: "لا يوجد تكليف حالي صالح للمدير المباشر في هذا الفرع أو أن درجته الوظيفية غير مناسبة" }),
          { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      if (eligibleAssignments.length > 1 && !resolvedManagerAssignmentGroupId) {
        return new Response(
          JSON.stringify({ error: "المدير المباشر له أكثر من تكليف حالي؛ يجب تحديد التكليف الإداري المقصود" }),
          { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      if (eligibleAssignments.length !== 1) {
        return new Response(
          JSON.stringify({ error: "التكليف الإداري المختار غير محدد بشكل فريد" }),
          { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      const selectedAssignment = eligibleAssignments[0];
      if (resolvedBranchId && resolvedBranchId !== selectedAssignment.branch_id) {
        return new Response(
          JSON.stringify({ error: "الفرع لا يتطابق مع التكليف الإداري المختار" }),
          { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      resolvedBranchId = selectedAssignment.branch_id;
      resolvedManagerAssignmentGroupId = selectedAssignment.assignment_group_id;
    }
    stage = "generate_password";
    const initialPassword = generateInitialPassword();

    stage = "create_auth_user";
    const { data: createdUser, error: createError } = await adminClient.auth.admin.createUser({
      email,
      password: initialPassword,
      email_confirm: true,
      user_metadata: {
        name,
        role,
        phone: phone || null,
        manager_id: manager_id || null,
        target: target ?? 0,
        branch_id: resolvedBranchId,
        manager_assignment_group_id: resolvedManagerAssignmentGroupId,
      },
    });

    if (createError) {
      const isDuplicate = createError.message?.toLowerCase().includes("already") ||
        createError.message?.toLowerCase().includes("registered");
      return new Response(
        JSON.stringify({
          error: isDuplicate ? "البريد الإلكتروني مسجل مسبقاً" : createError.message,
        }),
        { status: isDuplicate ? 409 : 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const createdUserId = createdUser.user?.id;
    if (!createdUserId) {
      throw new Error("تعذر الحصول على معرف المستخدم الجديد");
    }

    try {
      stage = "send_welcome_email";
      await sendWelcomeEmail({
        to: email,
        name,
        password: initialPassword,
        userId: createdUserId,
      });
    } catch (emailError) {
      // لا نترك حسابًا جديدًا بلا بيانات دخول وصلت إلى صاحبه.
      const { error: rollbackError } = await adminClient.auth.admin.deleteUser(createdUserId);
      if (rollbackError) {
        console.error("Failed to rollback user after welcome email failure", rollbackError.message);
      }
      throw emailError;
    }

    stage = "write_activity_log";
    await adminClient.from("activity_logs").insert({
      user_id: callerAuth.user.id,
      action_type: "user_create",
      entity_type: "user",
      entity_id: createdUserId,
      new_values: { email, name, role, welcome_email_sent: true },
    });

    return new Response(
      JSON.stringify({ success: true, user_id: createdUserId }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (err) {
    const errorMessage = err instanceof Error ? err.message : String(err);
    console.error("admin-create-user failed", JSON.stringify({
      stage,
      error: errorMessage.slice(0, 300),
    }));
    return new Response(
      JSON.stringify({ error: errorMessage || "خطأ غير متوقع" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
