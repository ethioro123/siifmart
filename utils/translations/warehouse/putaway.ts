import { TranslationBlock } from '../types';

export const putaway: TranslationBlock = {
    scanAnotherBin: { en: 'Scan another bin', am: 'ሌላ የማስቀመጫ ቦታ ይቃኙ', or: 'Bakka kuusaa biraa iskaanii godhi' },
    scannedBin: { en: 'Scanned bin', am: 'የተቃኘው ቦታ', or: 'Bakka iskaan godhame' },
    binUnrecorded: { en: 'Bin not recorded', am: 'ቦታው አልተመዘገበም', or: 'Bakki hin galmoofne' },
    invalidBin: { en: 'Scan a valid storage bin barcode.', am: 'ትክክለኛ የማስቀመጫ ቦታ ባርኮድ ይቃኙ።', or: 'Baarkoodii bakka kuusaa sirrii iskaanii godhi.' },
    binDetected: { en: 'Detected bin {location}', am: 'የተገኘ ቦታ {location}', or: 'Bakki {location} adda baafame' },
    binScanned: { en: 'Bin {location} scanned.', am: 'የማስቀመጫ ቦታ {location} ተቃኝቷል።', or: 'Bakki {location} iskaan godhameera.' },
    wrongSite: { en: 'This barcode belongs to another facility.', am: 'ይህ ባርኮድ የሌላ ተቋም ነው።', or: 'Baarkoodiin kun kan buufata biraati.' },
    foreignItem: { en: 'This product code belongs to another country.', am: 'ይህ የምርት ኮድ የሌላ አገር ነው።', or: 'Koodiin oomishaa kun kan biyya biraati.' },
    wrongItem: { en: 'Scan the product on this putaway line.', am: 'በዚህ የማስቀመጫ መስመር ላይ ያለውን ምርት ይቃኙ።', or: 'Oomisha sarara hojii kaaʼuu kana irra jiru iskaanii godhi.' },
    invalidCount: { en: 'Enter a positive physical quantity.', am: 'ከዜሮ የሚበልጥ በአካል የተቆጠረ ብዛት ያስገቡ።', or: 'Baayʼina qaamaan lakkaaʼame zeeroo caalu galchi.' },
    countLimit: { en: 'Enter {count} units or fewer.', am: '{count} ክፍሎች ወይም ከዚያ ያነሰ ያስገቡ።', or: 'Yuunitii {count} yookaan isaa gadi galchi.' },
    shelvedQuantity: { en: 'Placed {quantity} units of {item}.', am: '{quantity} ክፍሎች የ{item} ተቀምጠዋል።', or: 'Yuunitii {quantity} kan {item} kaaʼameera.' },
    placedUnits: { en: '{count} units placed', am: '{count} ክፍሎች ተቀምጠዋል', or: 'Yuunitii {count} kaaʼame' },
    recordedPlacementLines: { en: 'Placement is recorded for each job line.', am: 'ለእያንዳንዱ የሥራ መስመር ማስቀመጡ ተመዝግቧል።', or: 'Kaawwisni sarara hojii hundaaf galmaaʼeera.' },
    shortPlacementLines: { en: '{count} job lines have fewer units placed than expected.', am: 'በ{count} የሥራ መስመሮች ከተጠበቀው በታች ዕቃ ተቀምጧል።', or: 'Sarara hojii {count} irratti yuunitii eegame caalaa xiqqaatu kaaʼame.' },
    expectedQuantity: { en: 'Expected quantity', am: 'የሚጠበቀው ብዛት', or: 'Baayʼina eegamu' },
    quantityUnrecorded: { en: 'Placed quantity not recorded', am: 'የተቀመጠው ብዛት አልተመዘገበም', or: 'Baayʼinni kaaʼame hin galmoofne' },
    physicalCount: { en: 'Physical count', am: 'በአካል የተቆጠረ ብዛት', or: 'Lakkoofsa qaamaa' },
    allQuantity: { en: 'All ({count})', am: 'ሁሉም ({count})', or: 'Hunda ({count})' },
    placementSaved: { en: 'Stock placement saved.', am: 'የእቃው ማስቀመጥ ተመዝግቧል።', or: 'Kaawwisni kuusaa galmaaʼeera.' },
    completionUnconfirmed: { en: 'Stock placement was saved. Job completion was not confirmed. Reopen the job to finish without placing stock again.', am: 'ዕቃው መቀመጡ ተመዝግቧል። ሥራው መጠናቀቁ አልተረጋገጠም። እቃውን ደግመው ሳያስቀምጡ ለማጠናቀቅ ሥራውን ይክፈቱ።', or: 'Kaawwisni kuusaa galmaaʼeera. Xumurni hojii hin mirkanoofne. Kuusaa irra deebitee osoo hin kaaʼin xumuruuf hojii bani.' },
    lineUnavailable: { en: 'This item is no longer pending. Reopen the job before placing stock.', am: 'ይህ ዕቃ ከእንግዲህ በመጠባበቅ ላይ አይደለም። ከማስቀመጥዎ በፊት ሥራውን ደግመው ይክፈቱ።', or: 'Meeshaan kun kana booda hin eegu. Kuusaa kaaʼuun dura hojii deebisii bani.' },
    historyUnavailable: { en: 'Putaway history is unavailable.', am: 'የማስቀመጫ ታሪክ አልተገኘም።', or: 'Seenaan kaaʼuu hin argamne.' },
    cancelJob: { en: 'Cancel job', am: 'ሥራውን ሰርዝ', or: 'Hojii haqi' },
    cancelJobPrompt: { en: 'Cancel this unstarted putaway job?', am: 'ያልተጀመረውን የማስቀመጫ ሥራ ይሰርዙ?', or: 'Hojii kaaʼuu hin jalqabamne kana haqaa?' },
    cancelJobFailed: { en: 'Cancellation was not confirmed. Refresh the job before retrying.', am: 'ስረዛው አልተረጋገጠም። ከመድገምዎ በፊት ሥራውን ያድሱ።', or: 'Haqamuun hin mirkanoofne. Irra deebiʼuun dura hojii haaromsi.' },

    sameReceivingDayBin: { en: 'Same product received on the same day', am: 'በአንድ ቀን የተቀበለ ተመሳሳይ ምርት', or: 'Oomisha walfakkaatu guyyaa tokko fudhatame' },
    sameReceivingDayReason: { en: 'These batches were received on the same local date. Keep each lot separately labelled and check physical space before placement.', am: 'እነዚህ ሎቶች በአንድ የአካባቢ ቀን ተቀብለዋል። እያንዳንዱን ሎት በተለየ መለያ ያቆዩ እና ከማስቀመጥዎ በፊት ቦታውን ያረጋግጡ።', or: 'Lootiiwwan kun guyyaa naannoo tokko fudhatamaniiru. Tokkoon tokkoon lootii adda baasuuf mallattoo isaa tursiisi; kaaʼuun dura iddoo qaamaan mirkaneessi.' },
    sameLotBin: { en: 'Same product and lot', am: 'ተመሳሳይ ምርት እና ሎት', or: 'Oomishaafi lootii walfakkaatu' },

    assignedCategoryAisle: { en: 'Assigned category aisle', am: 'ለምድቡ የተመደበ መተላለፊያ', or: 'Daandii ramaddiif ramadame' },
    assignedCategoryZone: { en: 'Assigned category zone', am: 'ለምድቡ የተመደበ ዞን', or: 'Zoonii ramaddiif ramadame' },
    binLotConflict: {
        en: 'This bin cannot accept this lot. Scan another compatible bin.',
        am: 'ይህ ቦታ ይህን ሎት መቀበል አይችልም። ሌላ ተስማሚ ቦታ ይቃኙ።',
        or: 'Bakki kun lootii kana fudhachuu hin dandaʼu. Bakka mijatu biraa iskaanii godhi.'
    },
    placementFailed: { en: 'Stock placement was not confirmed.', am: 'ምርቱን ማስቀመጥ አልተረጋገጠም።', or: 'Kaawwisni meeshaa hin mirkanoofne.' },
    // PUTAWAY Tab UI
    syncOperations: { en: 'Sync Operations', am: 'ተግባራትን አስተካክል', or: 'Hojiiwwan Walsimsiisi' },
    noSku: { en: 'No SKU', am: 'SKU የለም', or: 'SKU Hin Jiru' },
    percentComplete: { en: '% Complete', am: '% ተጠናቋል', or: '% Xumurame' },

    putawayOperations: { en: 'Putaway Operations', am: 'የማስቀመጫ ስራዎች', or: 'Hojiiwwan Meeshaa Bakka Kaa\'uu' },
    putawayJobs: { en: 'Putaway Jobs', am: 'የማስቀመጫ ስራዎች', or: 'Hojiiwwan Bakka Kaa\'uu' },
    itemsToPutaway: { en: 'Items to Putaway', am: 'ለማስቀመጥ ዕቃዎች', or: 'Meeshalee Bakka Kaa\'aman' },
    storeReceivedGoods: { en: 'Start Putaway', am: 'ማስቀመጥ ጀምር', or: 'Bakka Kaa\'uu Jalqabi' },
    registered: { en: 'Registered', am: 'የተመዘገበ', or: 'Galmaa\'e' },

    // Putaway Hub
    hubTitle: { en: 'Putaway Operations Hub', am: 'የማስቀመጫ ስራዎች ማዕከል', or: 'Wiirtuu Meeshaa Bakka Kaa\'uu' },
    storageMatrixActive: { en: 'Storage Matrix Active', am: 'የማከማቻ ማትሪክስ ንቁ', or: 'Sirni Bakka Kuusaa Hojii Irra Jira' },
    capacity: { en: 'Capacity', am: 'አቅም', or: 'Dandeettii' },
    inbound: { en: 'Inbound', am: 'ገቢ', or: 'Seensa' },
    scanJobIdOrSku: { en: 'Scan Job ID or SKU...', am: 'የስራ መታወቂያ ወይም SKU ስካን...', or: 'Lakk. Hojii ykn SKU iskaan godhi...' },
    queueEmpty: { en: 'Storage Queue Empty', am: 'የማከማቻ ወረፋ ባዶ', or: 'Tarreen Kuusaa Duwwaadha' },
    progress: { en: 'Progress', am: 'ሂደት', or: 'Adeemsa' },
    putawayProgress: { en: 'Putaway Progress', am: 'የማስቀመጥ ሂደት', or: 'Adeemsa Bakka Kaa\'uu' },
    assignUser: { en: 'Assign User', am: 'ተጠቃሚ መድብ', or: 'Fayyadamaa Ramadi' },
    noPendingPutawayJobs: { en: 'No pending putaway jobs matching current filters.', am: 'ምንም የማስቀመጫ ስራዎች የሉም።', or: 'Hojiin meeshaa bakka kaa\'uu eeggatu hin jiru.' },
    startPutaway: { en: 'Start Putaway', am: 'ማስቀመጥ ጀምር', or: 'Bakka Kaa\'uu Jalqabi' },

    // General Statuses
    putaway: { en: 'Putaway', am: 'ማስቀመጥ', or: 'Bakka Kaa\'uu' },
    active: { en: 'Active', am: 'ንቁ', or: 'Hojii Irra' },
    pending: { en: 'Pending', am: 'በመጠባበቅ ላይ', or: 'Kan Eeggatu' },
    totalItems: { en: 'Total Items', am: 'ጠቅላላ ዕቃዎች', or: 'Meeshalee Waliigalaa' },
    system: { en: 'System', am: 'ስርዓት', or: 'Sirna' },
    search: { en: 'Search...', am: 'ፈልግ...', or: 'Barbaadi...' },
    process: { en: 'Process', am: 'ማቀነባበር', or: 'Hojii Irra Jira' },
    history: { en: 'History', am: 'ታሪክ', or: 'Seenaa' },
    noJobsFound: { en: 'No Jobs Found', am: 'ምንም ስራዎች አልተገኙም', or: 'Hojiin Hin Argamne' },
    noJobsMatchingFilters: { en: 'No jobs found matching your filters.', am: 'ከእርስዎ ማጣሪያዎች ጋር የሚስማማ ምንም ስራ አልተገኘም።', or: 'Hojiin calaqqee keessan wajjin walsimu hin argamne.' },
    inventoryItems: { en: 'Inventory Items', am: 'የእቃ ዝርዝር ዕቃዎች', or: 'Meeshalee Kuusaa' },
    deleteJobConfirm: { en: 'Are you sure you want to permanently delete this job?', am: 'ይህን ስራ በቋሚነት መሰረዝ እንደሚፈልጉ እርግጠኛ ነዎት?', or: 'Hojii kana guutummaatti haquu kee mirkaneeffattaa?' },
    assignWorker: { en: 'Assign Worker', am: 'ሰራተኛ መድብ', or: 'Hojjataa Ramadi' },
    scanLocation: { en: 'Scan Location', am: 'ቦታ ስካን ያድርጉ', or: 'Iddoo Iskaan Godhi' },
    scanSkuToConfirm: { en: 'Scan SKU to Confirm', am: 'ለማረጋገጥ SKU ስካን ያድርጉ', or: 'Mirkaneessuuf SKU Iskaan Godhi' },
    confirmLocation: { en: 'Confirm Location', am: 'ቦታውን ያረጋግጡ', or: 'Iddoo Mirkaneessi' },
    putawayQuantity: { en: 'Putaway Quantity', am: 'የማስቀመጫ መጠን', or: 'Baay\'ina Bakka Kaa\'amu' },
    locationOccupants: { en: 'Location Occupants', am: 'የቦታው ነዋሪዎች', or: 'Meeshalee Iddoo Kana Keessa Jiran' },
    sourceZone: { en: 'Source Zone', am: 'የመነሻ ቀጠና', or: 'Zoonii Ka\'umsaa' },
    destZone: { en: 'Destination Zone', am: 'የመድረሻ ቀጠና', or: 'Zoonii Geessaa' },
    jobDetails: { en: 'Job Details', am: 'የስራ ዝርዝሮች', or: 'Ibsa Hojii' },
    unassigned: { en: 'Unassigned', am: 'ያልተመደበ', or: 'Kan Hin Ramadamne' },
    completedAt: { en: 'Completed At', am: 'የተጠናቀቀበት ጊዜ', or: 'Yeroo Xumurame' },
    worker: { en: 'Worker', am: 'ሰራተኛ', or: 'Hojjataa' },

    // Scanner & Overflow Flow
    bayFullAssignNew: { en: 'Primary Bay Full? Assign Alternate Bay', am: 'ዋናው ቦታ ሞልቷል? አዲስ ቦታ መድብ', or: 'Bakki duraa guuteera? Bakka biraa ramadi' },
    revertToPrimaryBay: { en: 'Revert to Primary Bay', am: 'ወደ ዋናው ቦታ ተመለስ', or: 'Gara Bakka Duraatti Deebi\'i' },
    overflowModeActive: { en: 'Overflow Mode Activated', am: 'የትርፍ ቦታ ሁኔታ ነቅቷል', or: 'Haalli Bakka Dabalataa Hojii Irra Ooleera' },
    overflowInstruction: { en: 'Primary bay is full. Scan any target location barcode or select an existing storage bay below:', am: 'ዋናው ቦታ ስለሞላ አዲስ ቦታ ስካን ያድርጉ ወይም ከታች ካሉት ይምረጡ፡', or: 'Bakki duraa guuteera. Baarkoodii iddoo haaraa iskaan godhi ykn kan jiran keessaa filadhu:' },
    existingBaysForSku: { en: 'Existing Bays for SKU', am: 'ለዚህ SKU ያሉ ነባር ቦታዎች', or: 'Bakkeewwan meeshaa kanaaf duraan jiran' },
    itemVerification: { en: 'Item Verification', am: 'ዕቃ ማረጋገጥ', or: 'Meeshaa Mirkaneessuu' },
    stockMergeRequired: { en: 'Stock Merge Required', am: 'እቃዎችን ማጣመር ያስፈልጋል', or: 'Meeshaa Walitti Qindeeffamuu Qaba' },
    stockMergeInstruction: { en: 'Existing stock of this item is already at this location. Scan or submit again to confirm merge.', am: 'ይህ እቃ በዚህ ቦታ ላይ አስቀድሞ ይገኛል። ለማጣመር ደግመው ያረጋግጡ።', or: 'Meeshaan kun duraan iddoo kana jira. Walitti dabalamee akka kaa\'amu mirkaneessuuf deebisii iskaan godhi.' },
    alternateLocationScanned: { en: 'Alternate Location Scanned', am: 'አማራጭ ቦታ ተገኝቷል', or: 'Iddoon Biraa Iskaan Ta\'eera' },
    alternateLocationInstruction: { en: 'You scanned a different location from the suggested bay. Tap submit again to confirm placement here.', am: 'ከተጠቆመው ቦታ የተለየ ቦታ ስካን አድርገዋል። እዚህ ለማስቀመጥ ደግመው ያረጋግጡ።', or: 'Bakka siif eerame irraa iddoo biraa iskaan goote. Bakka kanatti kaa\'uu mirkaneessuuf lammata galchi.' },
    placementBlocked: { en: 'Placement Blocked', am: 'ማስቀመጥ አልተፈቀደም', or: 'Kaa\'uun Dhorkameera' },
    mixedSkuNotAllowed: { en: 'Mixed SKU storage is not allowed at this location.', am: 'የተለያዩ እቃዎችን በአንድ ቦታ ላይ ማስቀመጥ አይፈቀድም።', or: 'Iddoo kanatti meeshaalee adda addaa walitti kaa\'uun hin hayyamamu.' },
    scanLocationPlaceholder: { en: 'SCAN LOCATION', am: 'ቦታ ስካን ያድርጉ', or: 'IDDOO ISKAAN GODHI' },
    scanSkuPlaceholder: { en: 'SCAN SKU', am: 'SKU ስካን ያድርጉ', or: 'SKU ISKAAN GODHI' },
    assignedLocation: { en: 'Assigned Location', am: 'የተመደበ ቦታ', or: 'Iddoo Ramadame' },
    suggestedLocation: { en: 'Suggested Location', am: 'የተጠቆመ ቦታ', or: 'Iddoo Eerame' },
    awaitingScan: { en: 'Awaiting Scan', am: 'ስካን በመጠባበቅ ላይ', or: 'Iskaanii Eeggachaa' },
    zone: { en: 'Zone', am: 'ቀጠና', or: 'Zoonii' },
    aisle: { en: 'Aisle', am: 'መተላለፊያ', or: 'Daandii' },
    bay: { en: 'Bay', am: 'ቦታ', or: 'Kutaa' },

    // Step Indicator & Modal Workflow
    inboundIntake: { en: 'Cargo Intake', am: 'የጭነት ቅበላ', or: 'Simannaa Meeshaa Galu' },
    stagingAndOrigin: { en: 'Staging & Origin', am: 'የመድረሻ ቦታ እና መነሻ', or: 'Qophii fi Madda' },
    binSlotting: { en: 'Bin Routing', am: 'የቦታ መስመር', or: 'Qajeelcha Bakka Meeshaa' },
    allSlotted: { en: 'All Slotted', am: 'ሁሉም ተመድቧል', or: 'Hundinuu Ramadameera' },
    scanAndSlot: { en: 'Scan & Slot', am: 'ስካን እና መድብ', or: 'Iskaanii fi Ramadi' },
    shelfLock: { en: 'Review Completion', am: 'ማጠናቀቅን ከልስ', or: 'Xumura Irra Deebi\'ii Ilaali' },
    lockedSlotAll: { en: 'Locked (Slot All)', am: 'ተቆልፏል (ሁሉንም መድብ)', or: 'Cufamaadha (Hunda Ramadi)' },
    verifyAndStock: { en: 'Verify & Stock', am: 'አረጋግጥ እና አስቀምጥ', or: 'Mirkaneessi fi Kaa\'i' },
    slotAllVerifiedPrompt: {
        en: 'All items must be slotted and verified before shelf placement lock.',
        am: 'የመደርደሪያ ማስቀመጫ ከመቆለፉ በፊት ሁሉም ዕቃዎች መመደብ እና መረጋገጥ አለባቸው።',
        or: 'Meeshaaleen hundinuu bakka isaaniitti ramadamanii mirkanaawuu qabu.'
    },

    // Step 1 Intake
    inboundStagingIntake: { en: 'Inbound Staging Intake', am: 'የገቢ ማረፊያ ቅበላ', or: 'Simannaa Qophii Meeshaa Seensaa' },
    lines: { en: 'Lines', am: 'መስመሮች', or: 'Sararoota' },
    coldChain: { en: 'Cold Chain', am: 'ቀዝቃዛ ሰንሰለት', or: 'Kuusaa Qabbanaawaa' },
    verifyCargoPrompt: {
        en: 'Verify cargo at inbound dock staging before routing to warehouse storage bins.',
        am: 'ወደ መጋዘን ማከማቻ ከመመደብዎ በፊት በመርከቡ ማረፊያ ላይ ያለውን ጭነት ያረጋግጡ።',
        or: 'Meeshaa gara kuusaatti kaahuu dura buufata seensaa irratti mirkaneessi.'
    },
    inboundItemsManifest: { en: 'Inbound Items Manifest', am: 'የገቢ ዕቃዎች ዝርዝር', or: 'Gabaasa Meeshaalee Galanii' },
    lineItemsCount: { en: 'Line Items', am: 'የዕቃ መስመሮች', or: 'Tarree Meeshaalee' },

    // Step 2 Routing & Step 3 Placement
    step2RoutingPrompt: {
        en: 'Review the items. Live bin suggestions are recalculated from current site stock when scanning starts. Use the bottom scanning action to verify the actual location, SKU, and physical quantity before stock is posted.',
        am: 'ዕቃዎችን ይገምግሙ። ስካን ሲጀመር የቀጥታ የቦታ ጥቆማዎች አሁን ካለው የመጋዘን ክምችት ይሰላሉ። ክምችት ከመመዝገቡ በፊት ትክክለኛውን ቦታ፣ SKU እና ብዛት ለማረጋገጥ የታችኛውን የስካን እርምጃ ይጠቀሙ።',
        or: 'Meeshaalee irra deebi\'ii ilaali. Iddoon meeshaa eeramu qabeenya amma jiru irraa ofumaan shallagama. Bakka sirrii, SKU fi baay\'ina mirkaneessuuf mallattoo iskaanii gadii fayyadami.'
    },
    recordedBin: { en: 'Recorded bin: {bin}', am: 'የተመዘገበ ቦታ፡ {bin}', or: 'Bakka galmaa\'e: {bin}' },
    routingStrategyDesc: {
        en: 'Configured category aisles and zones first; consolidate matching SKU and lot only in a compatible location.',
        am: 'በምድብ የተመደቡ መተላለፊያዎችና ዞኖች መጀመሪያ፤ ተመሳሳይ SKU እና ሎት በተስማሚ ቦታ ብቻ ይጣመራሉ።',
        or: 'Dura daandii fi zoonii ramaddiif ramadame; SKU fi lottii walfakkaatu bakka mijatutti qofa walitti qabi.'
    },
    placementRecorded: { en: 'Placement recorded', am: 'ማስቀመጥ ተመዝግቧል', or: 'Kaawwisni galmaa\'eera' },
    shortPlacementRecorded: { en: 'Short placement recorded', am: 'የጎደለ ማስቀመጥ ተመዝግቧል', or: 'Kaawwisni hir\'uu galmaa\'eera' },
    awaitingPlacement: { en: 'Awaiting physical placement', am: 'አካላዊ ማስቀመጥን በመጠባበቅ ላይ', or: 'Bakka kaa\'amuu eeggachaa jira' },
    storageSlottingVerified: { en: 'Storage Slotting Verified', am: 'የማከማቻ ምደባ ተረጋግጧል', or: 'Ramaddiin Bakka Kuusaa Mirkanaa\'eera' },
    storageSlottingDesc: {
        en: 'All stock slotted to designated aisle, rack, and bin locations',
        am: 'ሁሉም ክምችት ወደ ተመደበው መተላለፊያ፣ መደርደሪያ እና ቦታ ገብቷል',
        or: 'Meeshaaleen hundinuu daandii, madaala fi iddoo ramadameetti kaa\'amaniiru'
    },
    itemsVerified: { en: 'Items Verified', am: 'ዕቃዎች ተረጋግጠዋል', or: 'Meeshaalee Mirkanaa\'an' },
    facilitySite: { en: 'Facility / Site', am: 'ተቋም / ቦታ', or: 'Wiirtuu / Bakka' },
    jobReference: { en: 'Job Reference', am: 'የስራ መለያ', or: 'Koodii Hojii' },
    originPoRef: { en: 'Origin / PO Ref', am: 'መነሻ / የግዢ ትዕዛዝ መለያ', or: 'Madda / Koodii Ajaja Bittaa' },
    reviewPlacementsNotice: {
        en: 'Review the recorded placements. Stock is updated when each placement is saved; completing the job closes its workflow.',
        am: 'የተመዘገቡትን ማስቀመጫዎች ይገምግሙ። እያንዳንዱ ሲቀመጥ ክምችት ይሻሻላል፤ ስራውን ማጠናቀቅ ሂደቱን ይዘጋል።',
        or: 'Kaawwisa galmaa\'e irra deebi\'ii ilaali. Qabeenyi akkuma kaa\'ameen sirreeffama; hojii xumuruun adeemsa cufa.'
    },

    // Scanner Overlay & Confirmation Actions
    enterShelvedQuantity: { en: 'Enter Shelved Quantity', am: 'የተቀመጠውን ብዛት ያስገቡ', or: 'Baay\'ina Kaa\'ame Galchi' },
    stepOf: { en: 'STEP {step} OF {total}', am: 'ደረጃ {step} ከ {total}', or: 'SADARKAA {step} KAN {total}' },
    confirmQuantity: { en: 'CONFIRM QUANTITY', am: 'ብዛትን አረጋግጥ', or: 'BAAY\'INA MIRKANEESSI' },
    confirmMerge: { en: 'CONFIRM MERGE', am: 'ማጣመርን አረጋግጥ', or: 'WALITTI DABALUU MIRKANEESSI' },
    blocked: { en: 'BLOCKED', am: 'ተዘግቷል', or: 'DHORKAMEERA' },
    warehouseScannerActiveMode: { en: 'Warehouse Scanner / Active Mode', am: 'የመጋዘን ስካነር / ንቁ ሁኔታ', or: 'Iskaanera Manna-Kuusaa / Hojjataa Jira' },
    enterCountMax: { en: 'Enter count (max {max})', am: 'ብዛት ያስገቡ (ከፍተኛ {max})', or: 'Baay\'ina galchi (hanga {max})' },
    scanLocationBarcodePrompt: { en: 'Scan a location barcode', am: 'የቦታ ባርኮድ ስካን ያድርጉ', or: 'Baarkoodii iddoo iskaan godhi' },
    incompatibleInventoryDetected: { en: 'Incompatible inventory detected:', am: 'የማይስማማ ክምችት ተገኝቷል:', or: 'Meeshaan walsimne argameera:' },
    completePutaway: { en: 'Complete Putaway', am: 'ማስቀመጥን ጨርስ', or: 'Kaawwisa Xumuri' },
    reviewCompletion: { en: 'Review completion', am: 'ማጠናቀቅን ከልስ', or: 'Xumura Irra Deebi\'ii Ilaali' },
    startScanning: { en: 'Start scanning', am: 'ስካን ማድረግ ጀምር', or: 'Iskaan Gochuu Jalqabi' },
    scanError: { en: 'Scan Error', am: 'የስካን ስህተት', or: 'Dogoggora Iskaanii' },
    success: { en: 'Success!', am: 'ተሳክቷል!', or: 'Milkaa\'eera!' },

    // Live Routing Suggestions
    livePutawayRouting: { en: 'Live putaway routing', am: 'የቀጥታ የማስቀመጫ መስመር', or: 'Qajeelcha Kaawwisa Meeshaa Battalaa' },
    routingError: {
        en: 'Could not refresh routing. Scan and verify a suitable bin, or retry.',
        am: 'መስመር ማደስ አልተቻለም። ተስማሚ ቦታ ስካን አድርገው ያረጋግጡ ወይም እንደገና ይሞክሩ።',
        or: 'Qajeelcha haaromsuun hin danda\'amne. Iddoo sirrii iskaan godhii mirkaneessi, ykn irra deebi\'i yaali.'
    },
    routingLoading: {
        en: 'Checking current site stock and storage zones…',
        am: 'የአሁኑን የመጋዘን ክምችት እና የማከማቻ ዞኖች በመፈተሽ ላይ…',
        or: 'Qabeenya manna-kuusaa fi zooniiwwan qorachaa jira…'
    },
    unitsRecordedInSnapshot: {
        en: '{count} units recorded in this stock snapshot.',
        am: '{count} ክፍሎች በዚህ የክምችት ቅጽበታዊ እይታ ተመዝግበዋል።',
        or: 'Kutaa {count} galmeen qabeenyaa kana irratti galmaa\'eera.'
    },
    alternatives: { en: 'Alternatives:', am: 'አማራጮች፡', or: 'Filannoowwan:' },
    noSuitableSuggestion: {
        en: 'No suitable suggestion. Check storage requirements and ask your warehouse lead for an authorized bin.',
        am: 'ተስማሚ ጥቆማ የለም። የማከማቻ መስፈርቶችን ያረጋግጡ እና የመጋዘኑን ኃላፊ የተፈቀደ ቦታ ይጠይቁ።',
        or: 'Iddoon eeramu hin jiru. Ulaagaalee kuusaa qoradhuutii hogganaa manna-kuusaa iddoo hayyamame gaafadhu.'
    },
    binFullFindNext: { en: 'Bin full — find next', am: 'ቦታው ሞልቷል — ቀጣዩን ፈልግ', or: 'Bakki guuteera — kan biraa barbaadi' },
    refreshSuggestions: { en: 'Refresh suggestions', am: 'ጥቆማዎችን አድስ', or: 'Eeruuwwan Haaromsi' },
    fullBinsNotice: {
        en: 'Full bins are skipped for this job. Scan the physical bin label to confirm placement.',
        am: 'የሞሉ ቦታዎች ለዚህ ስራ ይታለፋሉ። ማስቀመጥን ለማረጋገጥ ትክክለኛውን የቦታ መለያ ስካን ያድርጉ።',
        or: 'Bakkeewwan guutan hojii kanaaf ni darbu. Kaawwisa mirkaneessuuf leeblii iddoo iskaan godhi.'
    },
    checkedAt: { en: 'Checked {time}.', am: 'በ{time} ተረጋግጧል።', or: 'Sa\'aatii {time} qoratame.' },
};
