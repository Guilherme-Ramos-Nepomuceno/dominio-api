export interface IFamilyAccessUseCase {
    canRead(requesterId: string, targetUserId: string): Promise<boolean>
    canWrite(requesterId: string, targetUserId: string): Promise<boolean>
    assertCanRead(requesterId: string, targetUserId: string): Promise<void>
    assertCanWrite(requesterId: string, targetUserId: string): Promise<void>
}
