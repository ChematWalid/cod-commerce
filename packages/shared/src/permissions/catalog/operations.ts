import { definitionsFor } from './define';

const finance = definitionsFor('finance');
const analytics = definitionsFor('analytics');
const team = definitionsFor('team');
const delivery = definitionsFor('delivery');

export const FINANCE_PERMISSIONS = [
  finance.sensitive('finance.profit.view', 'See the profit report', 'عرض تقرير الأرباح', {
    en: 'The report with its figures and chart, and the results by product, wilaya and ad. Profit and cost by product, wilaya and ad also need “See purchase prices”. With few sales, the product cost in the report can tell a purchase price. Costs of the whole business, salaries among them, show as one total: if no other expense was recorded for the whole business on a day, it can be one person’s pay, even if there was ad spend or a store has costs of its own. Give this permission only to people who may know what you pay in total on a day.',
    ar: 'التقرير بأرقامه ورسمه البياني، والنتائج حسب المنتج والولاية والإعلان. يتطلب الربح والتكلفة حسب المنتج والولاية والإعلان أيضًا صلاحية «الاطلاع على أسعار الشراء». عند وجود مبيعات قليلة، قد تكشف تكلفة المنتجات في التقرير سعر الشراء. وتظهر مصاريف النشاط كله، ومنها الرواتب، كمجموع واحد: إذا لم يُسجَّل للنشاط كله مصروف آخر في يوم ما، فقد يكون هذا المجموع راتب شخص واحد، حتى لو سُجّل إنفاق على الإعلانات أو كانت لأحد المتاجر مصاريف خاصة به. امنح هذه الصلاحية فقط لمن يحق له معرفة مجموع ما تدفعه في اليوم.',
  }),
  finance.full('finance.expenses.add', 'Record expenses', 'تسجيل المصاريف'),
  finance.view('finance.expenses.view', 'See expenses', 'عرض المصاريف', {
    en: 'What the business spends and what is due. Salaries show as one total: the total of one day can be one person’s pay. With “See wallet balances and entries” the forecast also shows the salaries to come as one total: with one employee, that is their salary.',
    ar: 'ما ينفقه النشاط وما هو مستحق. تظهر الرواتب كمجموع واحد: قد يكون مجموع يوم واحد هو راتب شخص واحد. ومع صلاحية «عرض أرصدة المحافظ وحركاتها» تُظهر التوقعات المالية أيضًا الرواتب القادمة كمجموع واحد: إن كان لديك موظف واحد فهو راتبه.',
  }),
  finance.sensitive('finance.expenses.correct', 'Correct expenses', 'تصحيح المصاريف', {
    en: 'Correct or cancel a recorded expense, change its category, or change a past amount. Also needs “See expenses”. Correcting a salary needs “See salaries” as well.',
    ar: 'تصحيح مصروف مسجّل أو إلغاؤه، أو تغيير فئته، أو تعديل مبلغ سابق. تتطلب أيضًا صلاحية «عرض المصاريف». ويتطلب تصحيح راتب صلاحية «عرض الرواتب» كذلك.',
  }),
  finance.full('finance.expenses.edit', 'Edit expenses', 'تعديل المصاريف'),
  finance.view('finance.ad-spend.view', 'See ad spend', 'عرض الإنفاق على الإعلانات', {
    en: 'What you spend on ads, and the exchange rates that turn it into dinars.',
    ar: 'ما تنفقه على الإعلانات، وأسعار الصرف التي تحوّله إلى الدينار.',
  }),
  finance.full('finance.ad-spend.record', 'Record ad spend', 'تسجيل الإنفاق على الإعلانات', {
    en: 'Record what you spend on ads. Taking it from a wallet also needs “Add and spend money”.',
    ar: 'تسجيل ما تنفقه على الإعلانات. يتطلب خصمه من محفظة أيضًا صلاحية «إضافة المال وصرفه».',
  }),
  finance.sensitive('finance.ad-spend.correct', 'Correct ad spend', 'تصحيح الإنفاق على الإعلانات', {
    en: 'Correct or cancel ad spend already recorded. Also needs “See ad spend”.',
    ar: 'تصحيح إنفاق إعلاني مسجّل أو إلغاؤه. تتطلب أيضًا صلاحية «عرض الإنفاق على الإعلانات».',
  }),
  finance.full('finance.exchange-rates.edit', 'Set exchange rates', 'تحديد أسعار الصرف', {
    en: 'Set the rate used from today on, and the first rate of a currency nothing was recorded in yet, for any day. Also needs “See ad spend”.',
    ar: 'تحديد السعر المعتمد ابتداءً من اليوم، وأول سعر لعملة لم يُسجّل بها شيء بعد، لأي يوم. تتطلب أيضًا صلاحية «عرض الإنفاق على الإعلانات».',
  }),
  finance.sensitive('finance.exchange-rates.correct', 'Correct past exchange rates', 'تصحيح أسعار الصرف السابقة', {
    en: 'Set the rate of a past day, which changes the profit of that time. Also needs “See ad spend”.',
    ar: 'تحديد سعر يوم سابق، مما يغيّر أرباح تلك الفترة. تتطلب أيضًا صلاحية «عرض الإنفاق على الإعلانات».',
  }),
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
    en: 'Shows every entry behind a balance, refunds and delivery company payouts included, by amount and order number. Salaries show as one total a day: with one employee, or one salary paid that day, the total of one day is one person’s pay. Also needs “See purchase prices”, since a balance reveals them. The forecast needs “See expenses” as well.',
    ar: 'تُظهر كل حركة وراء الرصيد، بما فيها المبالغ المستردة ومدفوعات شركات التوصيل، بالمبلغ ورقم الطلب. تظهر الرواتب كمجموع واحد لكل يوم: إن كان لديك موظف واحد، أو دُفع راتب واحد في ذلك اليوم، فمجموع يوم واحد هو راتب شخص واحد. تتطلب أيضًا صلاحية «الاطلاع على أسعار الشراء» لأن الرصيد يكشفها. وتتطلب التوقعات المالية صلاحية «عرض المصاريف» كذلك.',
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
  team.sensitive('team.salaries.view', 'See salaries', 'عرض الرواتب', {
    en: 'The salary of each member. Also needs “See members”. With “See expenses”, also each salary payment by name.',
    ar: 'راتب كل عضو. تتطلب أيضًا صلاحية «عرض الأعضاء». ومع صلاحية «عرض المصاريف»، تظهر أيضًا كل دفعة راتب بالاسم.',
  }),
  team.sensitive('team.salaries.edit', 'Set salaries', 'تحديد الرواتب', {
    en: 'Set the salary of a member, also when inviting them. Nobody sets their own, or that of a member who has a permission they don’t have. Does not show the current salary.',
    ar: 'تحديد راتب عضو، وعند دعوته أيضًا. لا أحد يحدد راتبه بنفسه، ولا راتب عضو لديه صلاحية لا يملكها هو. لا تُظهر الراتب الحالي.',
  }),
  team.sensitive('team.salaries.pay', 'Pay salaries', 'دفع الرواتب', {
    en: 'Record that a member was paid their salary. The money leaves a wallet the whole business shares, so whoever records the payment needs this permission on every store. Nobody pays themselves. The amount shows only with “See salaries”.',
    ar: 'تسجيل دفع راتب عضو. يخرج المال من محفظة يتشاركها النشاط كله، لذلك يحتاج من يسجّل الدفع إلى هذه الصلاحية في كل المتاجر. لا أحد يدفع راتبه لنفسه. لا يظهر المبلغ إلا مع صلاحية «عرض الرواتب».',
  }),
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
