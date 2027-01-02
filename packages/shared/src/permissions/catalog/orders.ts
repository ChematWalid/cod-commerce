import { definitionsFor } from './define';

const { view, full, sensitive } = definitionsFor('orders');

export const ORDERS_PERMISSIONS = [
  full('orders.create', 'Create orders', 'إنشاء الطلبات'),
  view('orders.view', 'See own orders', 'عرض الطلبات الخاصة'),
  sensitive('orders.view-all', "See every member's orders", 'عرض طلبات جميع الأعضاء'),
  sensitive('orders.delete', 'Delete orders', 'حذف الطلبات'),
  full('orders.edit', 'Edit order details', 'تعديل تفاصيل الطلب'),
  sensitive('orders.items.edit', 'Change the products of an order', 'تغيير منتجات الطلب'),
  full('orders.dispatch', 'Send orders out for delivery', 'إرسال الطلبات للتوصيل'),
  full('orders.mark-delivered', 'Mark orders as delivered', 'تأكيد تسليم الطلبات'),
  full('orders.print-labels', 'Print shipping labels', 'طباعة بطاقات الشحن'),
  full('orders.confirm', 'Confirm orders with buyers', 'تأكيد الطلبات مع المشترين'),
  sensitive('orders.cancel', 'Cancel orders', 'إلغاء الطلبات'),
  full('orders.schedule', 'Schedule order delivery', 'جدولة موعد التسليم'),
  sensitive('orders.parcels.mark-lost', 'Mark a parcel as lost', 'تسجيل طرد كمفقود'),
  sensitive(
    'orders.parcels.settle-doubt',
    'Say whether an unanswered parcel was sent',
    'تحديد ما إذا أُرسل طرد لم تُجب عنه شركة التوصيل',
  ),
  sensitive('orders.parcels.correct-end', 'Correct how a parcel ended', 'تصحيح نهاية طرد'),
  sensitive('orders.acceptance.record', 'Record what a buyer kept of a parcel', 'تسجيل ما احتفظ به المشتري من الطرد', {
    en: 'Which products the buyer took, and the cash the courier collected.',
    ar: 'المنتجات التي أخذها المشتري، والمبلغ الذي حصّله الموصّل.',
  }),
  sensitive(
    'orders.acceptance.correct',
    'Correct what a buyer kept of a parcel',
    'تصحيح ما احتفظ به المشتري من الطرد',
    {
      en: 'Change or take back a record made earlier. It changes the cash you expect from the delivery company.',
      ar: 'تعديل تسجيل سابق أو التراجع عنه. يغيّر ذلك المبلغ المنتظر من شركة التوصيل.',
    },
  ),
  sensitive('orders.returns.create', 'Open a return', 'فتح طلب إرجاع'),
  full('orders.returns.process', 'Process returns', 'معالجة المرتجعات'),
  sensitive('orders.returns.reverse', 'Undo a processed return', 'التراجع عن مرتجع تمت معالجته'),
  view('orders.returns.view', 'See returns', 'عرض المرتجعات'),
  view('orders.stock-warnings.view', 'See which orders are short on stock', 'عرض الطلبات التي ينقصها المخزون', {
    en: 'Says yes or no for each product. How many are left also needs the permission to see stock.',
    ar: 'يجيب بنعم أو لا عن كل منتج. معرفة الكمية المتبقية تحتاج أيضًا إلى صلاحية عرض المخزون.',
  }),
  full('orders.comment', 'Add notes to orders', 'إضافة ملاحظات على الطلبات'),
  sensitive('orders.comments.delete', 'Delete order notes', 'حذف ملاحظات الطلبات'),
  sensitive('orders.discount', 'Change order prices and discounts', 'تغيير أسعار الطلبات وخصوماتها'),
  view('orders.customers.view', 'See buyers', 'عرض المشترين'),
  full('orders.customers.manage', 'Manage buyers', 'إدارة المشترين'),
  view('orders.spam.view', 'See held orders', 'عرض الطلبات المعلّقة'),
  full('orders.spam.manage', 'Review held orders and block buyers', 'مراجعة الطلبات المعلّقة وحظر المشترين'),
  full('orders.spam.unmark', 'Take the spam mark off orders', 'إزالة علامة الإزعاج عن الطلبات'),
  sensitive(
    'orders.spam.view-phone',
    'See full phone numbers of held orders',
    'عرض أرقام الهواتف كاملة للطلبات المعلّقة',
  ),
] as const;
