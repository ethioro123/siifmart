import { receivingScan } from './receivingScan';
import { frontline } from './frontline';
import { storeClosing } from './storeClosing';
import { dashboard } from './dashboard';
import { settingsAvailability } from './settingsAvailability';
import { movementIntegrity } from './movementIntegrity';
import {datePreferences} from './datePreferences';
import {fefo} from './fefo';
import { operationsReview } from './operationsReview';
import { receiptReview } from './receiptReview';
import { custody } from './custody';
import { transferEvidence } from './transferEvidence';
import {fulfillmentRecovery} from './fulfillmentRecovery';
import { approvalInbox } from '../approvalInbox';
import { TranslationBlock } from '../types';
import { core } from './core';
import { driverHub } from './driverHub';
import { docks } from './docks';
import { receiving } from './receiving';
import { picking } from './picking';
import { packing } from './packing';
import { putaway } from './putaway';
import { replenish } from './replenish';
import { modals } from './modals';
import { auxiliary } from './auxiliary';
import { messages } from './messages';
import { misc } from './misc';
import { count } from './count';
import { waste } from './waste';
import { returns } from './returns';
import { assign } from './assign';
import { labels } from './labels';
import { transfer } from './transfer';

export const warehouse: TranslationBlock = {
    ...settingsAvailability,
    ...storeClosing,
    ...frontline,
    ...movementIntegrity,
    datePreferences,
    ...fefo,
    ...operationsReview,
    ...receiptReview,
    ...custody,
    ...transferEvidence,
    ...fulfillmentRecovery,
    approvals: approvalInbox,
    ...core,
    ...driverHub,
    driverHub,
    docks,
    ...receiving,
    ...receivingScan,
    receiving,
    ...picking,
    picking,
    ...packing,
    packing,
    ...putaway,
    putaway,
    ...replenish,
    replenish,
    ...waste,
    waste,
    ...returns,
    returns,
    ...assign,
    assign,
    ...labels,
    labels,
    ...transfer,
    transfer,
    ...misc,
    misc,
    ...modals,
    modals,
    ...auxiliary,
    auxiliary,
    ...messages,
    messages,
    ...core,
    dashboard,
    core,
    ...count,
    count,
};
