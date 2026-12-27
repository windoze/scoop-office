#import <AppKit/AppKit.h>
#import <PDFKit/PDFKit.h>

// PDFKit owns its copy throughout the modal preview, including nested events.
// The operation must always present the print panel before it can spool a job.
int office_print_pdf(const void *bytes, int64_t length) {
    @autoreleasepool {
        if (!bytes || length <= 0 || ![NSThread isMainThread]) return -1;
        PDFDocument *document = nil;
        NSPrintInfo *settings = nil;
        @try {
            NSData *data = [NSData dataWithBytes:bytes length:(NSUInteger)length];
            document = [[PDFDocument alloc] initWithData:data];
            if (!document.pageCount) return -1;
            settings = [[NSPrintInfo sharedPrintInfo] copy];
            NSPrintOperation *operation = [document printOperationForPrintInfo:settings
                scalingMode:kPDFPrintPageScaleDownToFit autoRotate:YES];
            if (!operation) return -1;
            operation.jobTitle = @"Scoop Office";
            operation.showsPrintPanel = YES;
            operation.showsProgressPanel = YES;
            if ([operation runOperation]) return 1;
            return [operation.printInfo.jobDisposition isEqualToString:NSPrintCancelJob] ? 0 : -1;
        } @catch (NSException *error) {
            return -1;
        } @finally {
#if !__has_feature(objc_arc)
            [settings release];
            [document release];
#endif
        }
    }
}
