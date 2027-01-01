import { definitionsFor } from './define';

const finance = definitionsFor('finance');
const analytics = definitionsFor('analytics');
const team = definitionsFor('team');
const delivery = definitionsFor('delivery');

export const FINANCE_PERMISSIONS = [
  finance.full('finance.records.add', 'Record income', 'تسجيل الإيرادات'),
  finance.view('finance.records.view', 'See income records', 'عرض سجلات الإيرادات'),
  finance.sensitive('finance.records.delete', 'Delete income records', 'حذف سجلات الإيرادات'),
  finance.full('finance.expenses.add', 'Record expenses', 'تسجيل المصاريف'),
  finance.view('finance.expenses.view', 'See expenses', 'عرض المصاريف'),
  finance.sensitive('finance.expenses.delete', 'Delete expenses', 'حذف المصاريف'),
  finance.full('finance.expenses.edit', 'Edit expenses', 'تعديل المصاريف'),
  finance.sensitive('finance.study.view', 'See product studies', 'عرض دراسات المنتجات'),
  finance.full('finance.study.manage', 'Create and edit product studies', 'إنشاء دراسات المنتجات وتعديلها'),
  finance.sensitive('finance.study.delete', 'Delete product studies', 'حذف دراسات المنتجات'),
  finance.sensitive('finance.carrier-cash.view', 'See cash at delivery companies', 'عرض الأموال لدى شركات التوصيل', {
    en: 'What each delivery company holds for you and charges you, what you collected, the money of parcels still on the road, compensation for lost parcels, and which orders were paid out.',
    ar: 'ما تحتفظ به كل شركة توصيل لك وما تحتسبه عليك، وما حصّلته، وأموال الطرود التي ما زالت في الطريق، وتعويضات الطرود المفقودة، والطلبات التي دُفعت لك قيمتها.',
  }),
  finance.sensitive(
    'finance.collections.record',
    'Record collections from delivery companies',
    'تسجيل التحصيل من شركات التوصيل',
    {
      en: 'Record the money a delivery company hands over, with the charges it keeps from it. Also needs “See cash at delivery companies”.',
      ar: 'تسجيل المال الذي تسلّمه شركة التوصيل، مع الرسوم التي تقتطعها منه. تتطلب أيضًا صلاحية «عرض الأموال لدى شركات التوصيل».',
    },
  ),
  finance.sensitive('finance.collections.undo', 'Undo collections', 'التراجع عن التحصيل', {
    en: 'Undoing a collection puts its orders back to not paid out. Undoing a payment of charges puts the money back in the wallet, and you owe the charges again. Also needs “See cash at delivery companies”.',
    ar: 'عند التراجع عن تحصيل، تعود طلباته إلى حالة «لم تُدفع لك». وعند التراجع عن دفع رسوم، يعود المال إلى المحفظة وتصبح الرسوم مستحقة عليك من جديد. تتطلب أيضًا صلاحية «عرض الأموال لدى شركات التوصيل».',
  }),
  finance.sensitive('finance.carrier-charges.pay', 'Pay delivery company charges', 'دفع رسوم شركات التوصيل', {
    en: 'Pay from a wallet what a delivery company charges you. Also needs “See cash at delivery companies”.',
    ar: 'دفع ما تحتسبه عليك شركة التوصيل من إحدى المحافظ. تتطلب أيضًا صلاحية «عرض الأموال لدى شركات التوصيل».',
  }),
  finance.sensitive(
    'finance.carrier-balance.correct',
    'Correct what delivery companies owe',
    'تصحيح مستحقات شركات التوصيل',
    {
      en: 'Set the opening balance, change a billed return fee, or note that a company does not ask for money back. No money moves. Also needs “See cash at delivery companies”.',
      ar: 'ضبط الرصيد الافتتاحي، أو تعديل رسوم إرجاع محتسبة، أو تسجيل أن الشركة لا تطالب باسترداد مبلغ. لا ينتقل أي مال. تتطلب أيضًا صلاحية «عرض الأموال لدى شركات التوصيل».',
    },
  ),
  finance.sensitive('finance.wallets.view', 'See wallet balances and entries', 'عرض أرصدة المحافظ وحركاتها', {
    en: 'Shows every entry behind a balance, refunds and delivery company payouts included, by amount and order number. Salaries show as one total: with one employee, that is this person’s pay. Also needs “See purchase prices”, since a balance reveals them. The forecast needs “See expenses” as well.',
    ar: 'تُظهر كل حركة وراء الرصيد، بما فيها المبالغ المستردة ومدفوعات شركات التوصيل، بالمبلغ ورقم الطلب. تظهر الرواتب كمجموع واحد: إن كان لديك موظف واحد فهو راتبه. تتطلب أيضًا صلاحية «الاطلاع على أسعار الشراء» لأن الرصيد يكشفها. وتتطلب التوقعات المالية صلاحية «عرض المصاريف» كذلك.',
  }),
  finance.sensitive('finance.entries.record', 'Add and spend money', 'إضافة المال وصرفه', {
    en: 'Record money that comes into a wallet or is spent from it. Does not show balances.',
    ar: 'تسجيل المال الداخل إلى المحفظة أو المصروف منها. لا تُظهر الأرصدة.',
  }),
  finance.sensitive('finance.transfers.record', 'Move money between wallets', 'نقل المال بين المحافظ', {
    en: 'Record a transfer from one wallet to another. Does not show balances.',
    ar: 'تسجيل تحويل من محفظة إلى أخرى. لا تُظهر الأرصدة.',
  }),
  finance.sensitive(
    'finance.wallets.correct',
    'Correct balances and record capital',
    'تصحيح الأرصدة وتسجيل رأس المال',
    {
      en: 'Record what a wallet really holds, and the money owners put in or take out. Setting a balance also needs “See wallet balances and entries” and “See purchase prices”.',
      ar: 'تسجيل ما في المحفظة فعلًا، وما يضعه المالكون من مال أو يسحبونه. يتطلب ضبط الرصيد أيضًا صلاحيتي «عرض أرصدة المحافظ وحركاتها» و«الاطلاع على أسعار الشراء».',
    },
  ),
  finance.sensitive('finance.wallets.manage', 'Create and rename wallets', 'إنشاء المحافظ وإعادة تسميتها', {
    en: 'Archiving a wallet or bringing it back also needs “See wallet balances and entries” and “See purchase prices”.',
    ar: 'تتطلب أرشفة محفظة أو استعادتها أيضًا صلاحيتي «عرض أرصدة المحافظ وحركاتها» و«الاطلاع على أسعار الشراء».',
  }),
  finance.sensitive('finance.settings.edit', 'Change the default return fee', 'تغيير رسوم الإرجاع الافتراضية', {
    en: 'The fee counted for a returned parcel when the delivery company account names none. Also needs “See cash at delivery companies”.',
    ar: 'الرسوم المحتسبة على الطرد المرتجع عندما لا يحدد حساب شركة التوصيل رسومًا. تتطلب أيضًا صلاحية «عرض الأموال لدى شركات التوصيل».',
  }),
  finance.sensitive('finance.refunds.view', 'See refunds owed to buyers', 'عرض المبالغ المستردة المستحقة للمشترين', {
    en: 'What you owe each buyer for returned goods and exchanges, and what you already gave back.',
    ar: 'ما تدين به لكل مشترٍ عن السلع المرتجعة والاستبدالات، وما أعدته إليه.',
  }),
  finance.sensitive('finance.refunds.record', 'Pay refunds to buyers', 'دفع المبالغ المستردة للمشترين', {
    en: 'Record the money given back to a buyer, and the wallet it left. Also needs “See refunds owed to buyers”.',
    ar: 'تسجيل المال المعاد إلى المشتري والمحفظة التي خرج منها. تتطلب أيضًا صلاحية «عرض المبالغ المستردة المستحقة للمشترين».',
  }),
  finance.sensitive('finance.refunds.correct', 'Correct refunds', 'تصحيح المبالغ المستردة', {
    en: 'Lower a refund or raise it back, and correct a payment entered wrongly. Also needs “See refunds owed to buyers”.',
    ar: 'خفض مبلغ مسترد أو إعادة رفعه، وتصحيح دفعة أُدخلت خطأ. تتطلب أيضًا صلاحية «عرض المبالغ المستردة المستحقة للمشترين».',
  }),
  finance.sensitive(
    'finance.compensations.record',
    'Record compensation for lost parcels',
    'تسجيل تعويضات الطرود المفقودة',
    {
      en: 'Enter or raise what you expect from the delivery company, receive it, or give it back. Also needs “See cash at delivery companies”.',
      ar: 'إدخال ما تنتظره من شركة التوصيل أو رفعه، أو تسجيل استلامه أو إعادته. تتطلب أيضًا صلاحية «عرض الأموال لدى شركات التوصيل».',
    },
  ),
  finance.sensitive(
    'finance.compensations.correct',
    'Correct compensation for lost parcels',
    'تصحيح تعويضات الطرود المفقودة',
    {
      en: 'Lower what you expect, keep the money of a parcel that was found, or correct an entry. Also needs “See cash at delivery companies”.',
      ar: 'خفض ما تنتظره، أو الاحتفاظ بمال طرد عُثر عليه، أو تصحيح حركة. تتطلب أيضًا صلاحية «عرض الأموال لدى شركات التوصيل».',
    },
  ),
] as const;

export const ANALYTICS_PERMISSIONS = [
  analytics.view('analytics.view', 'See sales figures', 'عرض أرقام المبيعات'),
  analytics.view('analytics.visitors.view', 'See visitor figures', 'عرض أرقام الزوار'),
] as const;

export const TEAM_PERMISSIONS = [
  team.full('team.members.invite', 'Invite members', 'دعوة أعضاء'),
  team.view('team.members.view', 'See members', 'عرض الأعضاء'),
  team.sensitive('team.members.remove', 'Remove members', 'إزالة الأعضاء'),
  team.full('team.members.edit', 'Change member access', 'تغيير صلاحيات الأعضاء'),
  team.full('team.roles.create', 'Create roles', 'إنشاء أدوار'),
  team.view('team.roles.view', 'See roles', 'عرض الأدوار'),
  team.sensitive('team.roles.delete', 'Delete roles', 'حذف الأدوار'),
  team.full('team.roles.edit', 'Edit roles', 'تعديل الأدوار'),
  team.full('team.commissions.set', 'Set commission rates', 'تحديد نسب العمولات'),
  team.view('team.commissions.view', 'See commission rates', 'عرض نسب العمولات'),
  team.sensitive('team.commissions.delete', 'Delete commission rates', 'حذف نسب العمولات'),
  team.full('team.commissions.edit', 'Edit commission rates', 'تعديل نسب العمولات'),
] as const;

export const DELIVERY_PERMISSIONS = [
  delivery.full('delivery.carriers.connect', 'Connect delivery companies', 'ربط شركات التوصيل'),
  delivery.view('delivery.carriers.view', 'See delivery companies', 'عرض شركات التوصيل'),
  delivery.sensitive('delivery.carriers.delete', 'Remove delivery companies', 'إزالة شركات التوصيل'),
  delivery.full('delivery.carriers.edit', 'Edit delivery companies', 'تعديل شركات التوصيل'),
  delivery.full('delivery.pricing.create', 'Add delivery rates', 'إضافة أسعار التوصيل'),
  delivery.view('delivery.pricing.view', 'See delivery rates', 'عرض أسعار التوصيل'),
  delivery.sensitive('delivery.pricing.delete', 'Delete delivery rates', 'حذف أسعار التوصيل'),
  delivery.full('delivery.pricing.edit', 'Edit delivery rates', 'تعديل أسعار التوصيل'),
] as const;
