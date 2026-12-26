# Headwater Android — ProGuard/R8 Rules
#
# These rules are applied during release builds to shrink and obfuscate the code.
# Add keep rules here for any classes that are accessed via reflection or JNI.

# === Tauri / Rust JNI bridges ===
# Keep all native methods and their containing classes
-keepclasseswithmembernames class * {
    native <methods>;
}

# Keep Tauri annotation classes
-keep class app.tauri.** { *; }
-keep interface app.tauri.** { *; }

# Keep JNI-accessible classes
-keep class org.headwateross.client.** { *; }

# === Serde / JSON serialization ===
# Keep classes used for JSON serialization/deserialization
-keepattributes Signature
-keepattributes *Annotation*
-keep class **.*Serialization* { *; }

# === Kotlin coroutines ===
-keepclassmembers class kotlinx.coroutines.** {
    volatile <fields>;
}

# === Android framework ===
# Keep Parcelable implementations
-keep class * implements android.os.Parcelable {
    public static final android.os.Parcelable$Creator *;
}

# Keep Serializable classes
-keepclassmembers class * implements java.io.Serializable {
    static final long serialVersionUID;
    private static final java.io.ObjectStreamField[] serialPersistentFields;
    private void writeObject(java.io.ObjectOutputStream);
    private void readObject(java.io.ObjectInputStream);
    java.lang.Object writeReplace();
    java.lang.Object readResolve();
}

# === WebView / JavaScript interface ===
# Keep classes exposed to JavaScript
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}

# === Enum classes ===
-keepclassmembers enum * {
    public static **[] values();
    public static ** valueOf(java.lang.String);
}

# === Remove logging in release ===
-assumenosideeffects class android.util.Log {
    public static *** d(...);
    public static *** v(...);
    public static *** i(...);
}
