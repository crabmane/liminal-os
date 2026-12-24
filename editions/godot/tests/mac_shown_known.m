/* Hands over a known number of pictures and says how many, so that the count can be compared before the
app is read. No window is opened. Each kind is asked for only where this Mac has it. See mac_shown.py. */
#import <AppKit/AppKit.h>
#import <Metal/Metal.h>
#import <QuartzCore/CAMetalLayer.h>
#include <stdio.h>

int main(void) {
	int gl = 0, metal = 0;
	@autoreleasepool {
		NSOpenGLPixelFormatAttribute wanted[] = { NSOpenGLPFADoubleBuffer, NSOpenGLPFAColorSize, 32, 0 };
		NSOpenGLPixelFormat *format = [[NSOpenGLPixelFormat alloc] initWithAttributes:wanted];
		NSOpenGLContext *context = format ? [[NSOpenGLContext alloc] initWithFormat:format shareContext:nil] : nil;
		for (; context && gl < 30; gl++) {
			[context flushBuffer];
		}
		id<MTLDevice> device = MTLCreateSystemDefaultDevice();
		CAMetalLayer *layer = [CAMetalLayer layer];
		layer.device = device;
		layer.drawableSize = CGSizeMake(64, 64);
		for (int tries = 0; device && tries < 7; tries++) {
			@autoreleasepool {
				metal += [layer nextDrawable] != nil;
			}
		}
	}
	printf("%d %d\n", gl, metal);
	return 0;
}
