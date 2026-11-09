#import <Foundation/Foundation.h>
#import <CoreImage/CoreImage.h>
#import <CoreGraphics/CoreGraphics.h>
#include <math.h>
#include <stdint.h>
#include <stdio.h>

typedef struct {
    uint32_t width, height;
    float temperature, tint, baseline_exposure, boost, shadow_bias;
} RawerSystemInfo;

typedef struct {
    float exposure, kelvin, temperature, tint, contrast;
    float highlights, shadows, whites, blacks, saturation, vibrance;
} RawerSystemControls;

// Runs before the system's default view transform, on the RAW linear image.
// Zero controls leave the complete system baseline untouched.
@interface RawerLinearControls : CIFilter
@property(strong) CIImage *inputImage;
@property(strong) NSArray *values;
@property(strong) CIColorKernel *kernel;
@end
@implementation RawerLinearControls
- (NSArray *)inputKeys { return @[@"inputImage"]; }
- (CIImage *)outputImage {
    if (!self.inputImage) return nil;
    return [self.kernel applyWithExtent:self.inputImage.extent
                             arguments:[@ [self.inputImage] arrayByAddingObjectsFromArray:self.values]];
}
@end

@interface RawerSystemSession : NSObject
@property(strong) CIRAWFilter *raw API_AVAILABLE(macos(12.0));
@property(strong) CIContext *context;
@property float temperature;
@property float tint;
@property CGRect bounds;
@end
@implementation RawerSystemSession
@end

static void rawer_error(char *error, size_t size, NSString *message) {
    if (error && size) snprintf(error, size, "%s", message.UTF8String ?: "System RAW rendering failed");
}

static CIColorKernel *rawer_primary_kernel(void) {
    static CIColorKernel *kernel;
    static dispatch_once_t once;
    dispatch_once(&once, ^{
        kernel = [CIColorKernel kernelWithString:
            @"kernel vec4 rawerPrimary(__sample s, float contrast, float highlights, float shadows, float whites, float blacks, float saturation, float vibrance) {"
             "vec3 c=s.rgb; float y=dot(c,vec3(0.2126,0.7152,0.0722));"
             "if(y<=0.0000000001) return vec4(0.0,0.0,0.0,s.a);"
             "float z=log2(y/0.18); float sh=1.0/(1.0+exp2(z+1.0)); float hi=1.0/(1.0+exp2(1.0-z));"
             "float ev=2.0*(shadows*sh+highlights*hi)/100.0+(blacks*sh*sh+whites*hi*hi)/100.0;"
             "float target=0.18*exp2((z+ev)*exp2(contrast/100.0)); c*=target/y;"
             "float mx=max(max(c.r,c.g),max(c.b,0.00000001)); float mn=min(min(c.r,c.g),c.b);"
             "float chroma=clamp((mx-mn)/mx,0.0,1.0);"
             "float sat=(1.0+saturation/100.0)*(1.0+vibrance/100.0*(1.0-chroma));"
             "return vec4(vec3(target)+(c-vec3(target))*sat,s.a); }" ];
    });
    return kernel;
}

void *rawer_system_open(const char *path, RawerSystemInfo *info, char *error, size_t error_size) {
    @autoreleasepool {
        @try {
            if (@available(macOS 12.0, *)) {
                NSURL *url = [NSURL fileURLWithPath:@(path)];
                CIRAWFilter *raw = [CIRAWFilter filterWithImageURL:url];
                if (!raw || !raw.outputImage) {
                    rawer_error(error, error_size, @"macOS 系统不支持此 RAW 的显影");
                    return NULL;
                }
                raw.scaleFactor = 1.0;
                raw.draftModeEnabled = NO;
                CGRect bounds = CGRectIntegral(raw.outputImage.extent);
                if (!isfinite(bounds.size.width) || !isfinite(bounds.size.height) ||
                    bounds.size.width < 1 || bounds.size.height < 1 ||
                    bounds.size.width * bounds.size.height > 80000000.0) {
                    rawer_error(error, error_size, @"无效或过大的系统 RAW 尺寸");
                    return NULL;
                }
                CGColorSpaceRef space = CGColorSpaceCreateWithName(kCGColorSpaceExtendedLinearSRGB);
                CIContext *context = [CIContext contextWithOptions:@{
                    kCIContextWorkingColorSpace: (__bridge id)space,
                    kCIContextWorkingFormat: @(kCIFormatRGBAf),
                    kCIContextCacheIntermediates: @YES
                }];
                CGColorSpaceRelease(space);
                RawerSystemSession *session = [RawerSystemSession new];
                session.raw = raw;
                session.context = context;
                session.bounds = bounds;
                session.temperature = raw.neutralTemperature;
                session.tint = raw.neutralTint;
                *info = (RawerSystemInfo){(uint32_t)bounds.size.width, (uint32_t)bounds.size.height,
                    raw.neutralTemperature, raw.neutralTint, raw.baselineExposure, raw.boostAmount, raw.shadowBias};
                return (__bridge_retained void *)session;
            }
            rawer_error(error, error_size, @"系统 RAW 显影需要 macOS 12 或更高版本");
            return NULL;
        } @catch (NSException *exception) {
            rawer_error(error, error_size, exception.reason);
            return NULL;
        }
    }
}

int rawer_system_render(void *handle, const RawerSystemControls *p, float *rgba, char *error, size_t error_size) {
    @autoreleasepool {
        @try {
            if (@available(macOS 12.0, *)) {
                RawerSystemSession *session = (__bridge RawerSystemSession *)handle;
                CIRAWFilter *raw = session.raw;
                // These are user offsets. baselineExposure, shadowBias, boost and
                // every other camera-dependent system default are preserved.
                raw.exposure = p->exposure;
                raw.neutralTemperature = p->kelvin > 0 ? p->kelvin :
                    fmaxf(2000.0, fminf(50000.0, session.temperature * exp2f(p->temperature / 200.0)));
                raw.neutralTint = fmaxf(-150.0, fminf(150.0, session.tint + p->tint));
                if (p->contrast || p->highlights || p->shadows || p->whites || p->blacks || p->saturation || p->vibrance) {
                    CIColorKernel *kernel = rawer_primary_kernel();
                    if (!kernel) {
                        rawer_error(error, error_size, @"无法创建 RAW 线性调整处理器");
                        return 0;
                    }
                    RawerLinearControls *linear = [RawerLinearControls new];
                    linear.kernel = kernel;
                    linear.values = @[@(p->contrast), @(p->highlights), @(p->shadows), @(p->whites),
                        @(p->blacks), @(p->saturation), @(p->vibrance)];
                    raw.linearSpaceFilter = linear;
                } else {
                    raw.linearSpaceFilter = nil;
                }
                CIImage *image = raw.outputImage;
                if (!image || !CGRectEqualToRect(CGRectIntegral(image.extent), session.bounds)) {
                    rawer_error(error, error_size, @"系统 RAW 显影输出无效");
                    return 0;
                }
                CGColorSpaceRef space = CGColorSpaceCreateWithName(kCGColorSpaceExtendedLinearSRGB);
                [session.context render:image toBitmap:rgba rowBytes:(size_t)session.bounds.size.width * 16
                                 bounds:session.bounds format:kCIFormatRGBAf colorSpace:space];
                CGColorSpaceRelease(space);
                size_t center = ((size_t)session.bounds.size.width * (size_t)session.bounds.size.height / 2) * 4;
                if (!isfinite(rgba[center + 3]) || rgba[center + 3] < 0.99f) {
                    rawer_error(error, error_size, @"系统图形服务未能完成 RAW 显影");
                    return 0;
                }
                return 1;
            }
            rawer_error(error, error_size, @"系统 RAW 显影需要 macOS 12 或更高版本");
            return 0;
        } @catch (NSException *exception) {
            rawer_error(error, error_size, exception.reason);
            return 0;
        }
    }
}

void rawer_system_close(void *handle) {
    @autoreleasepool { CFBridgingRelease(handle); }
}
