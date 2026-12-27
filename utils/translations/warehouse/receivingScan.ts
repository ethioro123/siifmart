import type { TranslationBlock } from '../types';

export const receivingScan: TranslationBlock = {
    receivingChooseOrder: { en: 'Select the delivery PO', am: 'የአቅርቦቱን የግዢ ትዕዛዝ ይምረጡ', or: 'Ajaja bittaa geejjibaa filadhu' },
    receivingChooseOrderHint: { en: 'Match the PO number to the delivery paperwork before counting.', am: 'ከመቁጠርዎ በፊት የግዢ ትዕዛዝ ቁጥሩን ከማስረከቢያ ሰነዱ ጋር ያረጋግጡ።', or: 'Lakkaaʼuu dura lakkoofsa ajaja bittaa sanada geejjibaa wajjin mirkaneessi.' },
    receivingClearOrder: { en: 'Clear selected PO', am: 'የተመረጠውን የግዢ ትዕዛዝ ያስወግዱ', or: 'Ajaja bittaa filatame haqi' },
    receivingOrderUnavailable: { en: 'This PO is no longer open for receiving at this facility.', am: 'ይህ የግዢ ትዕዛዝ በዚህ ተቋም ለቅበላ ክፍት አይደለም።', or: 'Ajajni bittaa kun buufata kanatti fudhannaaf banaa miti.' },
    receivingManifestRetry: { en: 'Could not load the PO items. Try again.', am: 'የግዢ ትዕዛዝ ዕቃዎች መጫን አልተቻለም። እንደገና ይሞክሩ።', or: 'Meeshaaleen ajaja bittaa hin feʼamne. Irra deebiʼi.' },
    receivingScanNoLine: { en: 'No open line matched this scan. Verify the PO and item.', am: 'ከስካኑ ጋር የሚዛመድ ክፍት መስመር የለም። የግዢ ትዕዛዙንና ዕቃውን ያረጋግጡ።', or: 'Sarara banaa sakattaʼa kanaan walsimu hin jiru. Ajaja bittaa fi meeshaa mirkaneessi.' },
    receivingScanChooseLine: { en: 'More than one line matched. Select the correct item on the PO.', am: 'ከአንድ በላይ መስመሮች ተዛምደዋል። በግዢ ትዕዛዙ ላይ ትክክለኛውን ዕቃ ይምረጡ።', or: 'Sarara tokkoo ol walsime. Ajaja bittaa irratti meeshaa sirrii filadhu.' },
    receivingScanCounted: { en: '{product} counted · {count} units', am: '{product} ተቆጥሯል · {count} ክፍሎች', or: '{product} lakkaaʼame · yuunitii {count}' },
    receivingScanLimit: { en: 'This scan would exceed the remaining quantity of {count}.', am: 'ይህ ስካን የቀረውን {count} ብዛት ያልፋል።', or: 'Sakattaʼi kun baayʼina {count} hafe caala.' },
    receivingScanWrongItem: { en: 'The scan did not match {product} in this count.', am: 'ስካኑ በዚህ ቆጠራ ውስጥ ካለው {product} ጋር አልተዛመደም።', or: 'Sakattaʼi kun {product} lakkoofsa kana keessa jiru waliin hin simne.' },
    receivingOpenDetails: { en: 'Open details', am: 'ዝርዝር ይክፈቱ', or: 'Balʼina bani' },
    receivingReturnUnavailable: { en: 'No confirmed received quantity is available for this return.', am: 'ለዚህ መመለሻ የተረጋገጠ የቅበላ ብዛት የለም።', or: 'Deebii kanaaf baayʼinni fudhatame mirkanaaʼe hin jiru.' },
    receivingJobHistory: { en: 'Receiving job history', am: 'የቅበላ ሥራ ታሪክ', or: 'Seenaa hojii fudhannaa' },
    receivingRecordedReceipts: { en: 'Recorded receipts', am: 'የተመዘገቡ ቅበላዎች', or: 'Fudhannoowwan galmaaʼan' },
};
