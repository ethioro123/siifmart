import type { TranslationBlock } from '../types';

export const settingsAvailability: TranslationBlock = {
    qcPolicyUnavailable: { en: 'Configurable QC sampling and failure rules are unavailable in receiving.', am: 'በዕቃ መቀበያ ሂደት የሚዋቀሩ የጥራት ናሙናና ውድቀት ደንቦች አይገኙም።', or: 'Seerri saamuda fi kufaatii qulqullinaa kan qindaa’u yeroo meeshaa fudhachuu hin jiru.' },
    inventoryPolicyUnavailable: { en: 'Configurable lot rotation and expiry requirements need warehouse workflow support.', am: 'የሚዋቀሩ የሎት ማዞሪያና የማብቂያ ቀን መስፈርቶች የመጋዘን ሂደት ድጋፍ ይፈልጋሉ።', or: 'Marsaan tuutaa fi ulaagaaleen guyyaa xumuraa deeggarsa adeemsa mana kuusaa barbaadu.' },
    pickingPolicyUnavailable: { en: 'Picking uses the current scanning and location checks. Alternate picking methods and configurable bypasses are unavailable.', am: 'መልቀም የአሁኑን ቅኝትና ቦታ ማረጋገጫ ይጠቀማል። አማራጭ የመልቀሚያ ዘዴዎችና ማለፊያ ቅንብሮች አይገኙም።', or: 'Filannoon meeshaa sakatta’iinsa fi mirkaneessa bakka ammaa fayyadama. Malli filannoo biraa fi qindaa’ina irra darbu hin jiru.' },
    countPriorityZone: { en: 'Priority zone', am: 'ቅድሚያ የሚሰጠው ዞን', or: 'Zoonii dursa qabu' },
    countPriorityZoneHelp: { en: 'Select items in Zone A', am: 'በዞን A ያሉ ዕቃዎችን ይምረጡ', or: 'Meeshaalee Zoonii A keessaa fili' },
};
