// [NFR-009][UT-ORD-05]
// [BR-003][BR-004][BR-005][UT-ORD-03]
// [BR-011][NFR-009][UT-ORD-04]

import { describe, it, expect } from 'vitest';
import { canViewRecipientPii } from '#server/modules/order/order.policy';
import { ORDER_STATUSES } from '#shared/types/order';

import {assertWithinDeadline} from '#server/modules/order/order.policy';
import {SystemDeadlineClock} from '#server/modules/shared-infra/deadline-clock';
import {AppError, ERROR_CODES} from '#shared/constants/error-codes';

import {maskRecipientPii} from '#server/modules/order/order.policy';

const buyerId = 'buyer123';
const sellerId = 'seller456';
const otherUserId = 'other789';

const clock = new SystemDeadlineClock();
const dealine = new Date('2026-03-24T12:00:00Z');
const before1 = new Date(dealine.getTime() - 1);
const exact = new Date(dealine.getTime());
const after1 = new Date(dealine.getTime() + 1);

const homeDeliveryPii = {
    deliveryType: 'HOME_DELIVERY' as const,
    recipientName: 'NashHsu',
    recipientPhone: '67676667',
    recipientAddress: '6767 home',
    storeChain: null,
    storeName: null,
};

const storeDeliveryPii = {
    deliveryType: 'CONVENIENCE_STORE' as const,
    recipientName: 'HSUnana',
    recipientPhone: '88867676',
    recipientAddress: null,
    storeChain: '767ven',
    storeName: '676store',
};


describe('[NFR-009][UT-ORD-05] 誰可以看訂單問題', () => {
    it('[NFR-009][UT-ORD-05] buyer可以看到自己的訂單', () => {
        for (const status of ORDER_STATUSES) {
            const order = {
                buyerId,
                sellerId,
                status, 
                ORDER_STATUSES,
            };

            const canView = canViewRecipientPii('BUYER', buyerId, order);
            expect(canView).toBe(true);
        }
    });
    
    it('[NFR-009][UT-ORD-05] seller可以看到自己的訂單', () => {

        for (const status of ['PENDING_SHIPMENT', 'SHIPPING', 'PENDING_CONFIRMATION'] as const) {
            const order = {
                buyerId,
                sellerId,
                status,
                ORDER_STATUSES,
            };
            const canView = canViewRecipientPii('SELLER', sellerId, order);
            expect(canView).toBe(true);
        }

        for (const status of ['DISPUTED', 'COMPLETED', 'CANCELLED'] as const) {
            const order = {
                buyerId,
                sellerId,
                status,
                ORDER_STATUSES,
            };
            const canView = canViewRecipientPii('SELLER', sellerId, order);
            expect(canView).toBe(false);
        }   
    });

    it('[NFR-009][UT-ORD-05] 其他人不用看', () => {
        for (const status of ORDER_STATUSES) {
            const order = {
                buyerId,
                sellerId,
                status, 
                ORDER_STATUSES,
            };
            const canView = canViewRecipientPii('BUYER', otherUserId, order);
            expect(canView).toBe(false);

            const canViewSeller = canViewRecipientPii('SELLER', otherUserId, order);
            expect(canViewSeller).toBe(false);

            const otherPeople = canViewRecipientPii('OTHER', otherUserId, order);
            expect(otherPeople).toBe(false);
        }
    });
});

describe('[BR-003][BR-004][BR-005][UT-ORD-03] 時間有沒到', () => {
    for (const stage of ['SHIP', 'CONFIRM'] as const) {
        it ('[BR-003][BR-004][BR-005][UT-ORD-03] 在截止時間前', () => {
            expect(() => assertWithinDeadline(clock, before1, dealine, stage)).not.toThrow();
        });
    
        it ('[BR-003][BR-004][BR-005][UT-ORD-03] 在截止時間', () => {
            for (const now of [exact, after1]) {
                expect(() => assertWithinDeadline(clock, now, dealine, stage)).toThrowError(AppError);
                try {
                    assertWithinDeadline(clock, now, dealine, stage);
                } catch (error) {
                    if (error instanceof AppError) {
                        expect(error.httpStatus).toBe(422);
                        expect(error.code).toBe(ERROR_CODES.DEADLINE_EXPIRED);
                        expect(error.details?.stage).toBe(stage);
                    } else {
                        throw error;
                    }
                }
            }
        });
    }
});

describe('[BR-011][NFR-009][UT-ORD-04] 訂單誰看的到', () => {
    it('[BR-011][NFR-009][UT-ORD-04] 宅配,seller可以看到自己的訂單', () => {
        for (const status of ['PENDING_SHIPMENT', 'SHIPPING', 'PENDING_CONFIRMATION'] as const) {
            const order = {
                buyerId,
                sellerId,
                status,
                recipientPii: homeDeliveryPii,
            };
            const maskedPii = maskRecipientPii('SELLER', sellerId, order);
            expect(maskedPii).toEqual(homeDeliveryPii);
        }
    });

    it('[BR-011][NFR-009][UT-ORD-04] 67ven, store可以看到自己的訂單', () => {
                for (const status of ['PENDING_SHIPMENT', 'SHIPPING', 'PENDING_CONFIRMATION'] as const) {
            const order = {
                buyerId,
                sellerId,
                status,
                recipientPii: storeDeliveryPii,
            };
            const maskedPii = maskRecipientPii('SELLER', sellerId, order);
            expect(maskedPii).toEqual(storeDeliveryPii);
        }
    });

    it('[BR-011][NFR-009][UT-ORD-04] 其他人看不到訂單', () => {
        for (const status of ['DISPUTED', 'COMPLETED', 'CANCELLED'] as const) {
            const order = {
                buyerId,
                sellerId,
                status,
                recipientPii: homeDeliveryPii,
            };
            const maskedPii = maskRecipientPii('SELLER', sellerId, order);
            expect(maskedPii).toBeNull();
        }
    });

    it('[BR-011][NFR-009][UT-ORD-04] 賣家看不到買家的訂單', () => {
        for (const status of ['PENDING_SHIPMENT', 'SHIPPING', 'PENDING_CONFIRMATION'] as const) {
            const order = {
                buyerId,
                sellerId,
                status,
                recipientPii: homeDeliveryPii,
            };
            const maskedPii = maskRecipientPii('SELLER', otherUserId, order);
            expect(maskedPii).toBeNull();
        }
    });
});