/* Counts the pictures one macOS process hands over to be shown. See mac_shown.py.

Loaded beside the app by DYLD_INSERT_LIBRARIES. It wraps the two calls that end a picture, does each as
it was, and adds one to a number in a small file the test has made and reads: the first number for
OpenGL (-[NSOpenGLContext flushBuffer], which is what Godot's Compatibility renderer calls), the second
for Metal (-[CAMetalLayer nextDrawable], in case Godot draws OpenGL through Metal). It changes nothing
else and writes nowhere else. */
#include <fcntl.h>
#include <objc/runtime.h>
#include <stdatomic.h>
#include <stdint.h>
#include <stdlib.h>
#include <sys/mman.h>
#include <unistd.h>

static _Atomic uint64_t *counts;
static void (*flush)(id, SEL);
static id (*next)(id, SEL);

static void flushed(id self, SEL name) {
	flush(self, name);
	atomic_fetch_add(&counts[0], 1);
}

static id taken(id self, SEL name) {
	id drawable = next(self, name);
	if (drawable) {
		atomic_fetch_add(&counts[1], 1);
	}
	return drawable;
}

static Method method(const char *owner, const char *name) {
	Class found = (Class)objc_getClass(owner);
	return found ? class_getInstanceMethod(found, sel_registerName(name)) : NULL;
}

__attribute__((constructor)) static void begin(void) {
	const char *path = getenv("LIMINAL_SHOWN");
	int file = path ? open(path, O_RDWR) : -1;
	void *shared = mmap(NULL, 16, PROT_READ | PROT_WRITE, MAP_SHARED, file, 0);
	close(file);
	/* Without its file there is nothing to count in, and nothing is wrapped. */
	if (shared == MAP_FAILED) {
		return;
	}
	counts = shared;
	Method gl = method("NSOpenGLContext", "flushBuffer");
	Method metal = method("CAMetalLayer", "nextDrawable");
	/* The call as it was is kept before it is replaced, so that no picture finds nothing to do. */
	if (gl) {
		flush = (void (*)(id, SEL))method_getImplementation(gl);
		method_setImplementation(gl, (IMP)flushed);
	}
	if (metal) {
		next = (id(*)(id, SEL))method_getImplementation(metal);
		method_setImplementation(metal, (IMP)taken);
	}
}
