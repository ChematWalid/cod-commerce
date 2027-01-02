import { definitionsFor } from './define';

const tracking = definitionsFor('tracking');
const catalog = definitionsFor('catalog');
const offers = definitionsFor('offers');
const inventory = definitionsFor('inventory');

export const TRACKING_PERMISSIONS = [
  tracking.view('tracking.view', 'Follow own shipments', 'متابعة الشحنات الخاصة'),
  tracking.sensitive('tracking.view-all', "Follow every member's shipments", 'متابعة شحنات جميع الأعضاء'),
  tracking.full('tracking.update', 'Update shipment status', 'تحديث حالة الشحنة'),
] as const;

export const CATALOG_PERMISSIONS = [
  catalog.full('catalog.products.create', 'Add products', 'إضافة منتجات'),
  catalog.view('catalog.products.view', 'See products', 'عرض المنتجات'),
  catalog.sensitive('catalog.products.delete', 'Delete products', 'حذف المنتجات'),
  catalog.full('catalog.products.edit', 'Edit products', 'تعديل المنتجات'),
  catalog.full('catalog.collections.create', 'Add collections', 'إضافة تشكيلات'),
  catalog.view('catalog.collections.view', 'See collections', 'عرض التشكيلات'),
  catalog.sensitive('catalog.collections.delete', 'Delete collections', 'حذف التشكيلات'),
  catalog.full('catalog.collections.edit', 'Edit collections', 'تعديل التشكيلات'),
] as const;

export const OFFERS_PERMISSIONS = [
  offers.full('offers.create', 'Create offers', 'إنشاء عروض'),
  offers.view('offers.view', 'See offers', 'عرض العروض'),
  offers.sensitive('offers.delete', 'Delete offers', 'حذف العروض'),
  offers.full('offers.edit', 'Edit offers', 'تعديل العروض'),
] as const;

export const INVENTORY_PERMISSIONS = [
  inventory.full('inventory.stock.add', 'Receive new stock', 'إدخال مخزون جديد'),
  inventory.view('inventory.stock.view', 'See stock levels', 'عرض مستويات المخزون'),
  inventory.full('inventory.stock.adjust', 'Correct stock counts', 'تصحيح كميات المخزون'),
  inventory.sensitive('inventory.stock.export', 'Download stock as a file', 'تنزيل المخزون كملف', {
    en: 'Also needs “See stock levels”. Purchase prices are in the file only with “See purchase prices”.',
    ar: 'يلزم أيضًا «عرض مستويات المخزون». لا يحتوي الملف على أسعار الشراء إلا مع «الاطلاع على أسعار الشراء».',
  }),
  inventory.full('inventory.stock.import', 'Upload a stock sheet', 'رفع ملف المخزون', {
    en: 'Sets the counts of up to 1,000 products at once. Also needs “See stock levels”.',
    ar: 'يضبط كميات ما يصل إلى 1000 منتج دفعة واحدة. يلزم أيضًا «عرض مستويات المخزون».',
  }),
  inventory.sensitive('inventory.stock.stop-counting', 'Stop counting stock', 'إيقاف عدّ المخزون'),
  inventory.full('inventory.low-stock.edit', 'Set low-stock alerts', 'ضبط تنبيهات انخفاض المخزون'),
  inventory.sensitive('inventory.buy-prices', 'See purchase prices', 'الاطلاع على أسعار الشراء'),
  inventory.full('inventory.buy-prices.edit', 'Set purchase prices', 'ضبط أسعار الشراء'),
  inventory.view('inventory.locations.view', 'See stock locations', 'عرض مواقع المخزون', {
    en: 'Shows where the store keeps its stock. How many units each location holds also needs “See stock levels”.',
    ar: 'يعرض أين يحفظ المتجر مخزونه. لرؤية عدد الوحدات في كل موقع يلزم أيضًا «عرض مستويات المخزون».',
  }),
  inventory.full('inventory.locations.manage', 'Manage stock locations', 'إدارة مواقع المخزون', {
    en: 'Add, edit, close and reopen locations, and choose the one orders leave from by default.',
    ar: 'إضافة المواقع وتعديلها وإغلاقها وإعادة فتحها، واختيار الموقع الذي تخرج منه الطلبات افتراضيًا.',
  }),
  inventory.full('inventory.stock.transfer', 'Move stock between locations', 'نقل المخزون بين المواقع', {
    en: 'Moves units from one location to another. The total stock does not change. Also needs “See stock locations”.',
    ar: 'ينقل الوحدات من موقع إلى آخر دون تغيير المخزون الإجمالي. يلزم أيضًا «عرض مواقع المخزون».',
  }),
  inventory.view('inventory.packaging.view', 'See packaging', 'عرض مواد التغليف', {
    en: 'Shows the boxes and bags your parcels use, and how many are left. Their price also needs “See purchase prices”.',
    ar: 'يعرض العلب والأكياس التي تستعملها طرودك وكم بقي منها. لرؤية سعرها يلزم أيضًا «الاطلاع على أسعار الشراء».',
  }),
  inventory.full('inventory.packaging.edit', 'Manage packaging', 'إدارة مواد التغليف', {
    en: 'Add, edit and archive packaging, and choose the products that use it. Entering a first count also needs “Correct packaging counts”, and a price “Set purchase prices”.',
    ar: 'إضافة مواد التغليف وتعديلها وأرشفتها، واختيار المنتجات التي تستعملها. لإدخال أول عدد يلزم أيضًا «تصحيح كميات التغليف»، ولإدخال السعر «ضبط أسعار الشراء».',
  }),
  inventory.full('inventory.packaging.adjust', 'Correct packaging counts', 'تصحيح كميات التغليف', {
    en: 'Records packaging you received, counted, damaged or lost. Also needs “See packaging”.',
    ar: 'يسجّل مواد التغليف المستلمة أو المعدودة أو التالفة أو الضائعة. يلزم أيضًا «عرض مواد التغليف».',
  }),
  inventory.view('inventory.missing.view', 'See missing units', 'عرض القطع الناقصة', {
    en: 'Shows the units that did not come back with a return, and those given up. Their value also needs “See purchase prices”.',
    ar: 'يعرض القطع التي لم ترجع مع المرتجعات، والقطع المشطوبة. لرؤية قيمتها يلزم أيضًا «الاطلاع على أسعار الشراء».',
  }),
  inventory.sensitive('inventory.missing.settle', 'Settle missing units', 'تسوية القطع الناقصة', {
    en: 'Says that missing units were found, came back damaged, or are given up. Changes the stock. Also needs “See missing units”.',
    ar: 'يسجّل أن القطع الناقصة وُجدت أو رجعت تالفة أو شُطبت، ويغيّر المخزون. يلزم أيضًا «عرض القطع الناقصة».',
  }),
] as const;
