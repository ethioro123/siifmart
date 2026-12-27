import { TranslationBlock } from '../types';

export const transfer: any = {
    transferApprovedStatus: { en: 'Approved', am: 'ጸድቋል', or: 'Mirkanaa’e' },
    transferExpectedHidden: { en: 'Hidden for blind count', am: 'ለዕውር ቆጠራ ተደብቋል', or: 'Lakkoofsa jaamaaf dhokfame' },
    transferConfirming: { en: 'Submitting request…', am: 'ጥያቄው በመላክ ላይ…', or: 'Gaaffiin ergamaa jira…' },
    transferReviewAllocations: { en: 'Review allocations', am: 'የምደባዎችን ዝርዝር ይመልከቱ', or: 'Qoodinsa ilaali' },
    transferCriticalNeeds: { en: 'Critical stock needs', am: 'አስቸኳይ የክምችት ፍላጎቶች', or: 'Hanqina kuusaa ariifachiisaa' },
    transferStagedDrafts: { en: 'Transfer drafts', am: 'የዝውውር ረቂቆች', or: 'Wixinee dabarsaa' },
    transferHistoryUnavailable: { en: 'Transfer history could not be loaded.', am: 'የዝውውር ታሪኩ መጫን አልተቻለም።', or: 'Seenaa dabarsaa fe’uun hin danda’amne.' },
    transferMoreHistory: { en: 'Load more history', am: 'ተጨማሪ ታሪክ ጫን', or: 'Seenaa dabalataa fe’i' },
    transferCountUnavailable: { en: 'Receiving information could not be loaded.', am: 'የመቀበያ መረጃው መጫን አልተቻለም።', or: 'Odeeffannoo fudhannaa fe’uun hin danda’amne.' },
    transferCountSaveFailed: { en: 'The count could not be saved.', am: 'ቆጠራውን ማስቀመጥ አልተቻለም።', or: 'Lakkoofsa kuusuun hin danda’amne.' },
    transferResolutionType: { en: 'Discrepancy', am: 'ልዩነት', or: 'Garaagarummaa' },
    transferResolutionAction: { en: 'Action', am: 'እርምጃ', or: 'Tarkaanfii' },
    transferResolutionDetails: { en: 'Details', am: 'ዝርዝሮች', or: 'Bal’ina' },
    transferResolutionReview: { en: 'Review', am: 'ግምገማ', or: 'Gamaaggama' },
    transferDecisionRecorded: { en: 'Decision recorded', am: 'ውሳኔው ተመዝግቧል', or: 'Murtiin galmaa’eera' },
    transferResolutionSaveFailed: { en: 'The resolution could not be confirmed. Check the transfer before retrying.', am: 'መፍትሔው ሊረጋገጥ አልቻለም። ከመድገምዎ በፊት ዝውውሩን ያረጋግጡ።', or: 'Furmaatni hin mirkanoofne. Irra deebi’uun dura dabarsa ilaali.' },
    filterTransferStatus: { en: 'Filter transfer status', am: 'የዝውውር ሁኔታ ያጣሩ', or: 'Haala dabarsaa calali' },
    // Leaf translation for the key "transfer" itself (e.g. t('warehouse.transfer'))
    en: 'Transfer',
    am: 'ማስተላለፍ',
    or: 'Dabarsa Meeshaa',

    // Header & Hub Navigation
    transferHub: {
        en: 'Transfer Hub',
        am: 'የማስተላለፊያ ማዕከል',
        or: 'Wiirtuu Dabarsa Meeshaa'
    },
    interSiteTransfers: {
        en: 'Inter-Site Transfers',
        am: 'የጣቢያ-ጣቢያ ማስተላለፍ',
        or: 'Dabarsa Manna-Kuusaa'
    },
    requestManageTransfers: {
        en: 'Request & Manage Inter-Store Stock Shipments',
        am: 'የመደብር-መደብር የክምችት ጭነቶችን ይጠይቁ እና ያስተዳድሩ',
        or: 'Ergaa kuusaa suuqota gidduu gaafadhaa fi hogganaa'
    },
    activeTransfers: {
        en: 'Active Transfers',
        am: 'ንቁ ዝውውሮች',
        or: 'Dabarsawwan Hojirra Jiran'
    },
    transferCenter: {
        en: 'Transfer Center',
        am: 'የዝውውር ማዕከል',
        or: 'Wiirtuu Dabarsaa'
    },
    inTransitLabel: {
        en: 'In-Transit',
        am: 'በጉዞ ላይ',
        or: 'Karaarra Jira'
    },
    discrepancyCount: {
        en: 'Discrepancy',
        am: 'ልዩነት',
        or: 'Baqiyyaa'
    },
    allTransfers: {
        en: 'All Transfers',
        am: 'ሁሉም ዝውውሮች',
        or: 'Dabarsawwan Hunda'
    },
    ongoing: {
        en: 'Ongoing',
        am: 'በሂደት ላይ ያሉ',
        or: 'Kan Hojjatamaa Jiru'
    },
    noOngoingTransfers: {
        en: 'No active or ongoing transfer orders found',
        am: 'ምንም ንቁ ወይም በሂደት ላይ ያሉ የዝውውር ትዕዛዞች አልተገኙም',
        or: 'Ajajni dabarsa meeshaa hojirra jiru hin argamne'
    },

    // Modes & Tabs
    smartReplenish: {
        en: 'Smart Replenish',
        am: 'ብልጥ ድጋሚ አቅርቦት',
        or: 'Guutuu Qaxalee'
    },
    bulkPush: {
        en: 'Bulk Push',
        am: 'የጅምላ ማከፋፈያ',
        or: 'Rabsa Meeshaa Bal\'aa'
    },
    requestTab: {
        en: 'Request',
        am: 'ጥያቄ',
        or: 'Gaaffii'
    },
    singleProductMode: {
        en: 'Single Product',
        am: 'ነጠላ ምርት',
        or: 'Oomisha Qeenxee'
    },
    multipleProductsMode: {
        en: 'Multiple Products (Wave)',
        am: 'በርካታ ምርቶች (ሞገድ)',
        or: 'Oomishoota Hedduu (Marsaa)'
    },
    bulkDistributionTitle: {
        en: 'Bulk Distribution',
        am: 'የጅምላ ማከፋፈል',
        or: 'Rabsa Tuulaa Meeshaa'
    },
    bulkDistributionSubtitle: {
        en: 'Plan store allocations from one warehouse or DC',
        am: 'ከአንድ መጋዘን ወይም ማከፋፈያ ማዕከል የመደብር ድልድሎችን ያቅዱ',
        or: 'Manna-kuusaa ykn DC tokkorraa qoodiinsa suuqotaa karoorsaa'
    },
    distributionSource: {
        en: 'Distribution Source',
        am: 'የማከፋፈያ ምንጭ',
        or: 'Manna-Kuusaa Qoodiinsaa'
    },
    selectDistributionSource: {
        en: 'Select Distribution Source',
        am: 'የማከፋፈያ ምንጭ ይምረጡ',
        or: 'Giddugala Qoodiinsaa Filadhaa'
    },
    submitForApproval: {
        en: 'Submit for Approval',
        am: 'ለማጽደቅ አስገባ',
        or: 'Mirkaneessaaf Dhiyeessi'
    },
    submittingRequests: {
        en: 'Submitting requests…',
        am: 'ጥያቄዎችን በማስገባት ላይ…',
        or: 'Gaaffiilee dhiyeessaa jira…'
    },

    // Request Modal
    createTransferRequest: {
        en: 'Create Transfer Request',
        am: 'የዝውውር ጥያቄ ፍጠር',
        or: 'Gaaffii Dabarsaa Uumi'
    },
    transferRequest: {
        en: 'Transfer Request',
        am: 'የዝውውር ጥያቄ',
        or: 'Gaaffii Dabarsa Meeshaa'
    },
    sourceSite: {
        en: 'Source Site',
        am: 'መነሻ ጣቢያ',
        or: 'Giddugala Ka\'umsaa'
    },
    destinationSite: {
        en: 'Destination Site',
        am: 'መድረሻ ጣቢያ',
        or: 'Giddugala Geessituu'
    },
    selectSourceSite: {
        en: 'Select Source Site',
        am: 'መነሻ ጣቢያ ይምረጡ',
        or: 'Giddugala Ka\'umsaa Filadhaa'
    },
    selectDestinationSite: {
        en: 'Select Destination',
        am: 'መድረሻ ይምረጡ',
        or: 'Giddugala Geessituu Filadhaa'
    },
    interRegionBadge: {
        en: 'Inter-Region',
        am: 'የክልል-ክልል',
        or: 'Naannoo-Gidduu'
    },
    transferReasonPlaceholder: {
        en: 'Reason for transfer...',
        am: 'የዝውውር ምክንያት...',
        or: 'Sababa dabarsa meeshaa...'
    },
    backToEdit: {
        en: 'Back to Edit',
        am: 'ወደ ማስተካከል ተመለስ',
        or: 'Gara Gulaalaatti Deebi\'i'
    },

    // Details Modal
    transferDetails: {
        en: 'Transfer Details',
        am: 'የዝውውር ዝርዝሮች',
        or: 'Bal\'ina Dabarsaa'
    },
    routeLabel: {
        en: 'Route',
        am: 'መስመር',
        or: 'Karaa Dabarsaa'
    },
    requestedByLabel: {
        en: 'Requested By',
        am: 'የጠየቀው አካል',
        or: 'Kan Gaafate'
    },
    approvedByLabel: {
        en: 'Approved By',
        am: 'ያጸደቀው አካል',
        or: 'Kan Mirkaneesse'
    },
    approveTransfer: {
        en: 'Approve',
        am: 'አጽድቅ',
        or: 'Mirkaneessi'
    },
    rejectTransfer: {
        en: 'Reject',
        am: 'አትቀበል',
        or: 'Kuffisi / Didi'
    },
    deleteManifest: {
        en: 'Open cancellation reviews',
        am: 'የስረዛ ግምገማዎችን ክፈት',
        or: 'Sakatta’iinsa haqinsaa bani'
    },
    resolveDiscrepancy: {
        en: 'Resolve',
        am: 'ልዩነቱን ፍታ',
        or: 'Baqiyyaa Furi'
    },

    // Transfer Receiving & Custody Handshake
    shipmentReceiving: {
        en: 'Shipment Receiving',
        am: 'የጭነት መቀበያ',
        or: 'Fudhannaa Dabarsa Meeshaa'
    },
    receiptAccountability: {
        en: 'Receipt Accountability',
        am: 'የደረሰኝ ተጠያቂነት',
        or: 'Itti-Gaafatamummaa Fudhannaa'
    },
    blindCountRecordedToReceiver: {
        en: 'Blind count recorded to the signed-in receiver',
        am: 'የዕውር ቆጠራ ለገባው ተቀባይ ይመዘገባል',
        or: 'Lakkoofsi ija-cufaa eenyummaa hojjetaa fudhate jalatti galmaa\'a'
    },
    legalCustodyNotice: {
        en: 'Receipt record: The quantities and condition you entered will be saved under your employee identity when you accept this delivery.',
        am: 'የደረሰኝ መዝገብ፡ ይህንን ርክክብ ሲቀበሉ ያስገቧቸው ብዛቶች እና ሁኔታዎች በሠራተኛ መታወቂያዎ ስር ይቀመጣሉ።',
        or: 'Galmee Fudhannaa: Baay\'inaa fi haalli ati galchite akkuma fudhatteen maqaa fi eenyummaa kee jalatti galmaa\'ee hafa.'
    },
    relinquishingCustody: {
        en: 'Relinquishing Custody',
        am: 'ኃላፊነትን የሚያስረክብ',
        or: 'Dabarsa Harkaa (Kan Kennu)'
    },
    assumingCustody: {
        en: 'Assuming Custody',
        am: 'ኃላፊነትን የሚረከብ',
        or: 'Fudhannaa Harkaa (Kan Fudhatu)'
    },
    transitDriverCourier: {
        en: 'Transit Driver / Courier',
        am: 'የጉዞ አሽከርካሪ / መልእክተኛ',
        or: 'Konkolaachisaa Imalaa / Ergaa'
    },
    storeReceivingCustodian: {
        en: 'Store Receiving Custodian',
        am: 'የመደብር ርክክብ ተቆጣጣሪ',
        or: 'Eegduu Fudhannaa Suuqaa'
    },
    countMatchedDispatchRecord: {
        en: 'Count matched the dispatch record',
        am: 'ቆጠራው ከተላከው መዝገብ ጋር ተዛምዷል',
        or: 'Lakkoofsi galmee ergaa wajjiin guutummaatti walsimeera'
    },
    allUnitsGoodCondition: {
        en: 'All units received in Good Condition matching manifest ({jobId}).',
        am: 'ሁሉም ዕቃዎች ከማኒፌስቱ ({jobId}) ጋር በተዛመደ በጥሩ ሁኔታ ተቀብለዋል።',
        or: 'Meeshaaleen hundi haala gaariin kan galmee ({jobId}) wajjiin walsiman ta\'uun fudhatamaniiru.'
    },
    receiptVarianceRecorded: {
        en: 'Receipt variance recorded ({count} units)',
        am: 'የደረሰኝ ልዩነት ተመዝግቧል ({count} ዕቃዎች)',
        or: 'Baqiyyaan fudhannaa galmaa\'eera ({count} meeshaalee)'
    },
    conditionIssueRecorded: {
        en: 'Condition issue recorded ({count} items)',
        am: 'የሁኔታ ችግር ተመዝግቧል ({count} ዕቃዎች)',
        or: 'Miidhaan qorannoo meeshaa galmaa\'eera ({count} tarree)'
    },
    varianceAttributionNotice: {
        en: 'The quantities and condition you entered will be saved as received and attributed to you.',
        am: 'ያስገቧቸው ብዛቶች እና ሁኔታዎች እንደተቀበሉ ሆነው ይቀመጣሉ እና ለእርስዎ ይመደባሉ።',
        or: 'Baay\'inni fi haalli meeshaa ati galchite akkuma fudhatametti maqaa keetiin qabamee hafa.'
    },
    reviseCounts: {
        en: 'Revise Counts',
        am: 'ቆጠራዎችን ገምግም',
        or: 'Lakkoofsa Irra-Deebi\'ii Ilaali'
    },
    acceptVarianceAndTakeCustody: {
        en: 'Accept Variance & Take Custody',
        am: 'ልዩነቱን ተቀብለህ ኃላፊነት ውሰድ',
        or: 'Baqiyyaa Fudhadhuuti Harkatti Fudhadhu'
    },
    confirmReceiptAndTakeCustody: {
        en: 'Confirm Receipt & Take Custody',
        am: 'ደረሰኝ አረጋግጠህ ኃላፊነት ውሰድ',
        or: 'Fudhannaa Mirkaneessiitii Harkatti Fudhadhu'
    },
    submitCountAndAcceptResponsibility: {
        en: 'Submit Count & Accept Responsibility',
        am: 'ቆጠራ አስገባ እና ኃላፊነት ውሰድ',
        or: 'Lakkoofsa Galchiitii Itti-Gaafatamummaa Fudhadhu'
    },
    reviewAndAcceptReceipt: {
        en: 'Review & Accept Receipt',
        am: 'ደረሰኝ ገምግመህ ተቀበል',
        or: 'Fudhannaa Gamaggamiitii Mirkaneessi'
    },
    loadingTransferCount: {
        en: 'Loading transfer count…',
        am: 'የዝውውር ቆጠራን በመጫን ላይ…',
        or: 'Lakkoofsa dabarsaa fe\'aa jira…'
    },
    savingVerifiedCount: {
        en: 'Saving verified count…',
        am: 'የተረጋገጠውን ቆጠራ በማስቀመጥ ላይ…',
        or: 'Lakkoofsa mirkanaa\'e olkaa\'aa jira…'
    },

    // Item Conditions
    conditionGood: {
        en: 'Good',
        am: 'ጥሩ',
        or: 'Haala Gaarii'
    },
    conditionDamaged: {
        en: 'Damaged',
        am: 'የተጎዳ',
        or: 'Kan Miidhame'
    },
    conditionShortMissing: {
        en: 'Short / Missing',
        am: 'ጎድሎ / የጠፋ',
        or: 'Kan Hir\'ate / Dhabame'
    },

    // Statuses
    draft: {
        en: 'Draft',
        am: 'ረቂቅ',
        or: 'Wixinee'
    },
    requested: {
        en: 'Requested',
        am: 'የተጠየቀ',
        or: 'Gaafatameera'
    },
    approved: {
        en: 'Approved',
        am: 'የጸደቀ',
        or: 'Mirkanaa\'eera'
    },
    picking: {
        en: 'Picking',
        am: 'በማንሳት ላይ',
        or: 'Buqqifamaa Jira'
    },
    picked: {
        en: 'Picked',
        am: 'ተነስቷል',
        or: 'Buqqifameera'
    },
    packed: {
        en: 'Packed',
        am: 'ተሞልቷል',
        or: 'Saamsameera'
    },
    shipped: {
        en: 'Shipped',
        am: 'ተልኳል',
        or: 'Ergameera'
    },
    inTransit: {
        en: 'In-Transit',
        am: 'በጉዞ ላይ',
        or: 'Karaarra Jira'
    },
    delivered: {
        en: 'Delivered',
        am: 'ደርሷል',
        or: 'Geessifameera'
    },
    received: {
        en: 'Received',
        am: 'ተቀብሏል',
        or: 'Fudhatameera'
    },
    cancelled: {
        en: 'Cancelled',
        am: 'ተሰርዟል',
        or: 'Haqameera'
    },
    rejected: {
        en: 'Rejected',
        am: 'ተቀባይነት አላገኘም',
        or: 'Kufaa Ta\'eera'
    },
    resolved: {
        en: 'Resolved',
        am: 'ተፈትቷል',
        or: 'Furameera'
    },

    // History
    transferHistory: {
        en: 'Transfer History',
        am: 'የዝውውር ታሪክ',
        or: 'Seenaa Dabarsa Meeshaa'
    },
    completedAndFinalizedShipments: {
        en: 'Completed and finalized shipments',
        am: 'የተጠናቀቁ እና የተረጋገጡ ጭነቶች',
        or: 'Ergawwan xumuraman fi fudhataman'
    },
    searchHistoryPlaceholder: {
        en: 'Search transfers by ID, job number, site, product or worker...',
        am: 'ዝውውሮችን በመታወቂያ፣ በስራ ቁጥር፣ በጣቢያ፣ በምርት ወይም በሰራተኛ ይፈልጉ...',
        or: 'Dabarsa meeshaa lakkoofsa eeyyamaa, iddoo, oomisha ykn hojjetaadhaan barbaadaa...'
    },
    completedByLabel: {
        en: 'Completed By',
        am: 'ያጠናቀቀው አካል',
        or: 'Kan Xumure'
    },
    noHistoryFound: {
        en: 'No historical transfer records found',
        am: 'ምንም የታሪክ የዝውውር መዝገቦች አልተገኙም',
        or: 'Galmeen seenaa dabarsaa hin argamne'
    }
};
