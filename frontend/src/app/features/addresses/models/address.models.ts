export type AddressType = 'home' | 'work' | 'other';

export interface CustomerAddress {
  readonly id: string;
  readonly fullName: string;
  readonly mobile: string;
  readonly alternateMobile: string | null;
  readonly addressLine1: string;
  readonly addressLine2: string;
  readonly landmark: string | null;
  readonly city: string;
  readonly state: string;
  readonly postalCode: string;
  readonly country: string;
  readonly addressType: AddressType;
  readonly isDefault: boolean;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface SaveAddressPayload {
  readonly fullName: string;
  readonly mobile: string;
  readonly alternateMobile: string | null;
  readonly addressLine1: string;
  readonly addressLine2: string;
  readonly landmark: string | null;
  readonly city: string;
  readonly state: string;
  readonly postalCode: string;
  readonly country: string;
  readonly addressType: AddressType;
  readonly isDefault: boolean;
}

export interface AddressListResponseData {
  readonly addresses: readonly CustomerAddress[];
  readonly maxAllowed: number;
}
