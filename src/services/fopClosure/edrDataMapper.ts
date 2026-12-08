import { EdrApplicantTypes, EdrOperationData, EdrOperationObjectNames, EdrSendDocumentsTables } from '#providers/edr/types.js'

import { ApplicationData } from '#models/fopClosureApplicationData.types.js'

export default class FopClosureEdrDataMapperService {
    private readonly uaPhoneNumberRegExp = /^\+380(\d{2})(\d{3})(\d{2})(\d{2})$/

    getOperationDataFile(data: ApplicationData): string {
        return Buffer.from(JSON.stringify(this.toOperationData(data))).toString('base64')
    }

    private toOperationData(data: ApplicationData): EdrOperationData {
        const { lastName, firstName, middleName, phoneNumber, email } = data

        return {
            name: EdrOperationObjectNames.Person,
            objects: [
                {
                    name: EdrOperationObjectNames.Applicant,
                    objects: [],
                    attributes: {
                        applicantType: EdrApplicantTypes.EApplicant,
                        pdSurname: lastName,
                        pdName: firstName,
                        pdParentName: middleName ?? null,
                        appPhone: this.toEdrPhoneNumber(phoneNumber),
                        appEmail: email,
                    },
                    opId: null,
                },
                {
                    name: EdrOperationObjectNames.DocumentsGroup,
                    objects: [],
                    attributes: { sendDocumentsTable: EdrSendDocumentsTables.RegistrationCard },
                    opId: null,
                },
            ],
            attributes: {},
            opId: null,
        }
    }

    private toEdrPhoneNumber(phoneNumber: string): string {
        return phoneNumber.replace(this.uaPhoneNumberRegExp, '+38(0$1)-$2-$3-$4')
    }
}
