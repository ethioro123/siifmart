import { categoryRouting } from './categoryRouting';
import { TranslationBlock } from '../types';

export const labels: any = {
    ...categoryRouting,
    zoneLayoutLoading: { en: 'Loading the saved facility layout…', am: 'የተቀመጠውን የቦታ አቀማመጥ በመጫን ላይ…', or: 'Teessuma kuufame feʼaa jira…' },
    zoneLayoutLoadFailed: { en: 'The saved facility layout could not be loaded. Retry loading the zones.', am: 'የተቀመጠውን የቦታ አቀማመጥ መጫን አልተቻለም። ዞኖቹን እንደገና ይጫኑ።', or: 'Teessumni kuufame feʼamuu hin dandeenye. Zoonii feʼuuf irra deebiʼii yaali.' },
    // Leaf translation for the key "labels" itself (e.g. t('warehouse.labels'))
    en: 'Labels',
    am: 'መለያዎች',
    or: 'Mallattoo Meeshaa',

    livePreviewStatus: {
        en: 'Live',
        am: 'ቀጥታ',
        or: 'Kallattiin'
    },
    specializationLabelSizeHelp: {
        en: 'Labels with zone or aisle specializations require Medium size or larger.',
        am: 'የዞን ወይም የመተላለፊያ ልዩ አጠቃቀም ያላቸው መለያዎች መካከለኛ ወይም ከዚያ በላይ መጠን ያስፈልጋቸዋል።',
        or: 'Mallattoon ramaddii addaa zoonii ykn daandii qabu hamma giddugaleessaa ykn isaa ol barbaada.'
    },
    aisleSpecializationPlaceholder: {
        en: 'Not assigned — enter specialization',
        am: 'አልተመደበም — ልዩ አጠቃቀም ያስገቡ',
        or: 'Hin ramadamne — ramaddii addaa galchi'
    },
    zoneScopeTitle: {
        en: 'Whole zone', am: 'ሙሉ ዞን', or: 'Zoonii guutuu'
    },
    zoneScopeHelp: {
        en: 'Describes the whole zone, for example Fresh Produce. It does not set aisle specializations.',
        am: 'ሙሉ ዞኑን ይገልጻል፣ ለምሳሌ ትኩስ ምርቶች። የመተላለፊያዎችን ልዩ አጠቃቀም አይወስንም።',
        or: 'Zoonii guutuu ibsa, fakkeenyaaf Kuduraa fi Muduraa. Ramaddii addaa daandii hin murteessu.'
    },
    aisleScopeTitle: {
        en: 'Individual aisles in this zone', am: 'በዚህ ዞን ያሉ ነጠላ መተላለፊያዎች', or: 'Daandii dhuunfaa zoonii kana keessaa'
    },
    aisleScopeHelp: {
        en: 'Set what each numbered aisle is for, for example Leafy Greens or Fruit. Each aisle is independent. Save the zone to save all descriptions.',
        am: 'እያንዳንዱ ቁጥር ያለው መተላለፊያ ለምን እንደሚውል ይግለጹ፣ ለምሳሌ ቅጠላ ቅጠል ወይም ፍራፍሬ። እያንዳንዱ መተላለፊያ የተለየ ነው። ሁለቱንም ክፍሎች ለማስቀመጥ የዞኑን ማስቀመጫ ይጠቀሙ።',
        or: 'Daandiin lakkoofsa qabu hundi maalif akka oolu ibsi, fakkeenyaaf Kuduraa Baalaa ykn Muduraa. Daandiin hundi of dandaʼa. Kutaa lamaan kuusuuf qabduu zoonii ittiin kuusan fayyadami.'
    },
    zoneSpecializations: {
        en: 'Optional specializations', am: 'አማራጭ ልዩ አጠቃቀሞች', or: 'Ramaddii addaa filannoo'
    },
    zoneSpecialization: {
        en: 'Zone specialization', am: 'የዞን ልዩ አጠቃቀም', or: 'Ramaddii addaa zoonii'
    },
    aisleSpecialization: {
        en: 'Aisle specialization', am: 'የመተላለፊያ ልዩ አጠቃቀም', or: 'Ramaddii addaa daandii'
    },
    zoneSpecializationsHelp: {
        en: 'Management descriptions only. Location labels, barcodes and movement rules stay separate. Clear a description to remove it.',
        am: 'የአስተዳደር መግለጫዎች ብቻ። የቦታ መለያዎች፣ ባርኮዶች እና የእንቅስቃሴ ደንቦች የተለዩ ናቸው። ለማስወገድ መግለጫውን ያጥፉ።',
        or: 'Ibsa bulchiinsaa qofa. Mallattoon iddoo, baarkoodii fi seerri sochii addatti turu. Haquuf ibsa duwwaa godhi.'
    },
    // Hub Header & Modes
    labelPrintingHub: {
        en: 'Label Printing Hub',
        am: 'የመለያ ማተሚያ ማዕከል',
        or: 'Wiirtuu Maxxansa Mallattoo'
    },
    managementAndIdentitySystems: {
        en: 'Print product and storage location labels',
        am: 'የምርት እና የማከማቻ ቦታ መለያዎችን ያትሙ',
        or: 'Mallattoo oomishaa fi iddoo kuusaa maxxansi'
    },
    productsMode: {
        en: 'Products',
        am: 'ምርቶች',
        or: 'Oomishoota'
    },
    baysMode: {
        en: 'Bays',
        am: 'ቦታዎች',
        or: 'Iddoo Kuusaa'
    },
    selectFacilityToPrepareLabels: {
        en: 'Select a facility to prepare labels.',
        am: 'መለያዎችን ለማዘጋጀት ተቋም ይምረጡ።',
        or: 'Mallattoo qopheessuuf giddugala filadhaa.'
    },

    // Format & Size Presets
    formatLabel: {
        en: 'Format',
        am: 'ቅርጸት',
        or: 'Boca'
    },
    sizeLabel: {
        en: 'Size',
        am: 'መጠን',
        or: 'Hamma'
    },
    barcodeFormat: {
        en: 'Barcode',
        am: 'ባርኮድ',
        or: 'Baarkoodii'
    },
    qrCodeFormat: {
        en: 'QR Code',
        am: 'QR ኮድ',
        or: 'QR Koodii'
    },

    // Bay Location Selector
    zoneFieldLabel: {
        en: 'Zone ({min}–{max})',
        am: 'ዞን ({min}–{max})',
        or: 'Zoonii ({min}–{max})'
    },
    aisleFieldLabel: {
        en: 'Aisle (1–{max})',
        am: 'መተላለፊያ (1–{max})',
        or: 'Daandii Kuusaa (1–{max})'
    },
    bayFieldLabel: {
        en: 'Bay (1–{max})',
        am: 'ቦታ (1–{max})',
        or: 'Iddoo / Bayii (1–{max})'
    },
    noConfiguredZonesAvailable: {
        en: 'No configured zones are available at this facility. Configure the warehouse layout before printing bay labels.',
        am: 'በዚህ ተቋም ምንም የተዋቀሩ ዞኖች አይገኙም። የቦታ መለያዎችን ከማተምዎ በፊት የመጋዘን አቀማመጥን ያዋቅሩ።',
        or: 'Giddugala kanatti zooniin qophaa\'e hin jiru. Waraqaa iddoo maxxansuun dura tartiiba manna-kuusaa qopheessaa.'
    },
    facilityLayoutConfigured: {
        en: 'Facility inventory layout active ({count} zones configured)',
        am: 'የተቋሙ ክምችት አቀማመጥ ንቁ ነው ({count} ዞኖች ተዋቅረዋል)',
        or: 'Tartiibni kuusaa giddugalaa hojiirra jira (Zooniin {count} qophaa\'eera)'
    },
    configuredZoneRange: { en: 'Zones {first}–{last}', am: 'ዞኖች {first}–{last}', or: 'Zoonii {first}–{last}' },
    selectConfiguredBayError: { en: 'Select a configured storage bay.', am: 'የተዋቀረ የማከማቻ ቦታ ይምረጡ።', or: 'Bakka kuusaa qophaa\'e filadhu.' },
    selectFacilityProductError: { en: 'Select a product at this facility by SKU or barcode.', am: 'በዚህ ተቋም ውስጥ ምርትን በSKU ወይም በባርኮድ ይምረጡ።', or: 'Giddugala kanatti oomisha SKU ykn baarkoodiin filadhu.' },
    validLabelCopiesError: { en: 'Choose 1–{max} whole label copies.', am: 'ከ1–{max} ሙሉ የመለያ ቅጂዎችን ይምረጡ።', or: 'Koppii mallattoo guutuu 1–{max} filadhu.' },
    awaitingSkuLabel: { en: 'Awaiting SKU', am: 'SKU በመጠባበቅ ላይ', or: 'SKU eeggachaa jira' },
    zonesAvailable: {
        en: 'Available',
        am: 'ይገኛሉ',
        or: 'Ni jiru'
    },
    generateLocationLabelButton: {
        en: 'Generate location label',
        am: 'የቦታ መለያ ፍጠር',
        or: 'Mallattoo iddoo uumi'
    },

    // Product Search & Matching
    searchProductOrScanSku: {
        en: 'Search Product Name or Scan SKU...',
        am: 'የምርት ስም ይፈልጉ ወይም SKU ይቃኙ...',
        or: 'Maqaa Oomishaa barbaadi ykn SKU iskaani...'
    },
    matchedBadge: {
        en: 'Matched',
        am: 'ተዛምዷል',
        or: 'Walsimeera'
    },
    noUniqueProductMatch: {
        en: 'No unique product match — scan an exact SKU or barcode',
        am: 'ምንም የተዛመደ ምርት የለም - ትክክለኛውን SKU ወይም ባርኮድ ይቃኙ',
        or: 'Oomishni walsimu hin argamne — SKU ykn baarkoodii sirrii iskaani'
    },
    printQtyHeader: {
        en: 'PRINT QTY',
        am: 'የህትመት ብዛት',
        or: 'BAAY\'INA MAXXANSAA'
    },
    printProductBarcodeButton: {
        en: 'PRINT PRODUCT {format}',
        am: 'የምርት {format} አትም',
        or: '{format} OOMISHAA MAXXANSI'
    },
    labelsTipsNotice: {
        en: 'TIPS: Labels include price and category by default. For inventory tracking, use barcodes for faster scanning.',
        am: 'ጠቃሚ ምክር፡ መለያዎች በነባሪ ዋጋ እና ምድብ ያካትታሉ። ለክምችት ክትትል ፈጣን ቅኝት ለማድረግ ባርኮዶችን ይጠቀሙ።',
        or: 'GORSII: Mallattoon gatii fi ramaddii of keessaa qaba. Hordoffii kuusaatiif iskaanii saffisaa gochuuf baarkoodii fayyadamaa.'
    },

    // Preview Card & Live Output
    liveLocationPreview: {
        en: 'Live Location Preview',
        am: 'የቀጥታ የቦታ ቅድመ እይታ',
        or: 'Dura-Ilaalcha Qajeeltoo Iddoo'
    },
    liveBarcodePreview: {
        en: 'Live Barcode Preview',
        am: 'የቀጥታ የባርኮድ ቅድመ እይታ',
        or: 'Dura-Ilaalcha Qajeeltoo Baarkoodii'
    },
    expandPreviewButton: {
        en: 'Expand preview',
        am: 'ቅድመ እይታን አስፋ',
        or: 'Dura-ilaalcha bal\'isi'
    },
    quickPreviewButton: {
        en: 'QUICK PREVIEW',
        am: 'ፈጣን ቅድመ እይታ',
        or: 'DURA-ILAALCHA ARIIFATAA'
    },
    retailPriceLabel: {
        en: 'Retail Price',
        am: 'የችርቻሮ ዋጋ',
        or: 'Gatii Quncheessaa'
    },
    classificationLabel: {
        en: 'Classification',
        am: 'ምድብ / ክፍል',
        or: 'Ramaddii Meeshaa'
    },
    locationIdentifierLabel: {
        en: 'Location Identifier',
        am: 'የቦታ መለያ',
        or: 'Adda Baastuu Iddoo'
    },
    zoneTitle: { en: 'Zone', am: 'ዞን', or: 'Zoonii' },
    aisleTitle: { en: 'Aisle', am: 'መተላለፊያ', or: 'Daandii Kuusaa' },
    bayTitle: { en: 'Bay', am: 'ቦታ', or: 'Iddoo / Bayii' },
    warehouseLocationSuffix: {
        en: '{facility} Location',
        am: 'የ{facility} ቦታ',
        or: 'Iddoo {facility}'
    },
    inventoryProductFallback: {
        en: 'Inventory Product',
        am: 'የክምችት ምርት',
        or: 'Oomisha Kuusaa'
    },
    thermalDirectPaper: {
        en: 'Thermal Direct Paper',
        am: 'ቴርማል ዳይሬክት ወረቀት',
        or: 'Waraqaa Termaalii Qajeeltoo'
    },
    scannableHighContrast: {
        en: 'High-contrast artwork',
        am: 'ከፍተኛ ንፅፅር ያለው ምስል',
        or: 'Suuraa walfaallaa ol-aanaa qabu'
    },

    // Modal
    barcodeAndThermalPreviewTitle: {
        en: 'Barcode & Thermal Label Preview',
        am: 'የባርኮድ እና የቴርማል መለያ ቅድመ እይታ',
        or: 'Dura-Ilaalcha Baarkoodii fi Mallattoo Termaalii'
    },
    scannabilityCheckSubtitle: {
        en: 'Review the generated label and check its payload before printing',
        am: 'ከማተምዎ በፊት የተፈጠረውን መለያ ይመልከቱ እና የውሂብ ጭነቱን ያረጋግጡ',
        or: 'Maxxansuu dura mallattoo uumame ilaalaa fi qabiyyee isaa mirkaneessaa'
    },
    opticalVerificationLabel: {
        en: 'Optical Verification',
        am: 'የኦፕቲካል ማረጋገጫ',
        or: 'Mirkaneessa Iskaanii'
    },
    scannableBadge: {
        en: 'Scannable',
        am: 'ሊቃኝ የሚችል',
        or: 'Kan Iskaanamu'
    },
    reviewBadge: {
        en: 'Review',
        am: 'ይገምግሙ',
        or: 'Irra Deebi\'ii Ilaali'
    },
    scannerEmittedValueLabel: {
        en: 'Business identifier:',
        am: 'የንግድ መለያ፡',
        or: 'Adda baastuu daldalaa:'
    },
    businessIdentifierLabel: {
        en: 'Business identifier:',
        am: 'የንግድ መለያ፡',
        or: 'Adda baastuu daldalaa:'
    },
    copyBusinessIdentifier: {
        en: 'Copy business identifier',
        am: 'የንግድ መለያውን ቅዳ',
        or: 'Adda baastuu daldalaa garagalchi'
    },
    symbologyLabel: {
        en: 'Symbology:',
        am: 'የኮድ አይነት፡',
        or: 'Gosa Mallattoo:'
    },
    labelPresetLabel: {
        en: 'Label Preset:',
        am: 'የመለያ ቅድመ-ቅምጥ፡',
        or: 'Qophii Durii Mallattoo:'
    },
    printCopiesTitle: {
        en: 'Print Copies',
        am: 'የህትመት ቅጂዎች',
        or: 'Koppii Maxxansaa'
    },
    batchQuantitySubtitle: {
        en: 'Batch quantity',
        am: 'የቡድን ብዛት',
        or: 'Baay\'ina walitti-qabamaa'
    },
    closePreviewButton: {
        en: 'Close Preview',
        am: 'ቅድመ እይታን ዝጋ',
        or: 'Dura-ilaalcha Cufi'
    },
    printLabelsNowButton: {
        en: 'Print {count} Labels Now',
        am: 'አሁን {count} መለያዎችን አትም',
        or: 'Amma Mallattoowwan {count} Maxxansi'
    },
    printSingleLabelNowButton: {
        en: 'Print Label Now',
        am: 'አሁን መለያ አትም',
        or: 'Amma Mallattoo Maxxansi'
    },
    thermalSimulationLabel: {
        en: '1:1 Thermal Output Simulation',
        am: '1:1 የቴርማል ውጤት ማስመሰል',
        or: 'Walsimsiisa Bu\'aa Termaalii 1:1'
    },
    payloadValidationLabel: {
        en: 'Payload format check',
        am: 'የውሂብ ጭነት ቅርጸት ማረጋገጫ',
        or: 'Mirkaneessa bifa qabiyyee'
    },
    validPayloadBadge: {
        en: 'Format valid',
        am: 'ቅርጸቱ ትክክል ነው',
        or: 'Bifti sirrii dha'
    },
    invalidLabelIdentifier: {
        en: 'Enter a supported identifier before printing. Code 128 identifiers may contain up to 48 characters.',
        am: 'ከማተምዎ በፊት የሚደገፍ መለያ ያስገቡ። የCode 128 መለያዎች እስከ 48 ቁምፊ ሊኖራቸው ይችላል።',
        or: 'Maxxansuu dura adda baastuu deeggarame galchaa. Adda baastuun Code 128 hanga arfama 48 qabaachuu danda\'a.'
    },
    renderedLabelOutput: {
        en: 'Generated print output',
        am: 'የተፈጠረ የህትመት ውጤት',
        or: 'Bu\'aa maxxansaa uumame'
    },
    labelOutputDimensions: {
        en: 'Label size: {dimensions}',
        am: 'የመለያ መጠን፦ {dimensions}',
        or: 'Hammamtaa mallattoo: {dimensions}'
    },
    preparingLabelOutput: {
        en: 'Preparing generated label…',
        am: 'የተፈጠረው መለያ እየተዘጋጀ ነው…',
        or: 'Mallattoon uumame qophaa jira…'
    },
    labelOutputUnavailable: {
        en: 'The label output could not be generated. Review the label details and try again.',
        am: 'የመለያ ውጤቱ ሊፈጠር አልቻለም። የመለያውን ዝርዝር ይመርምሩና እንደገና ይሞክሩ።',
        or: 'Bu\'aan mallattoo uumamuu hin dandeenye. Bal\'ina mallattoo ilaalaa, irra deebi\'aa yaalaa.'
    },
    labelScaleInstruction: {
        en: 'Print at 100% scale with page headers and footers disabled. Physical scan quality depends on the printer and scanner.',
        am: 'የገጽ ራስጌና ግርጌ ተሰናክለው በ100% ልኬት ያትሙ። የአካላዊ ቅኝት ጥራት በማተሚያውና በቃኚው ላይ ይመረኮዛል።',
        or: 'Hammamtaa 100% irratti maxxansaa, mataa fi miila fuulaa cufaa. Qulqullinni iskaanii maxxansaa fi iskaana irratti hundaa\'a.'
    }
};
