import java.security.MessageDigest
import java.time.Instant
import java.util.zip.ZipEntry
import java.util.zip.ZipFile
import java.util.zip.ZipOutputStream

plugins {
    java
    id("com.gradleup.shadow") version "9.6.1"
}

group = findProperty("vex.group") as String
version = findProperty("vex.version") as String

val paperApi = "io.papermc.paper:paper-api:26.3.build.258-stable"
val graalVersion = "25.6.5.1"

dependencies {
    compileOnly(paperApi)
    // GraalJS (community) is shaded into the jar so servers need nothing else installed.
    implementation("org.graalvm.polyglot:polyglot:$graalVersion")
    implementation("org.graalvm.polyglot:js-community:$graalVersion")

    testImplementation(paperApi)
    testImplementation("org.mockbukkit.mockbukkit:mockbukkit-v26.3:4.131.0")
    testImplementation(platform("org.junit:junit-bom:5.11.4"))
    testImplementation("org.junit.jupiter:junit-jupiter")
    testRuntimeOnly("org.junit.platform:junit-platform-launcher")
}

java {
    toolchain { languageVersion.set(JavaLanguageVersion.of(25)) }
}

tasks.withType<JavaCompile>().configureEach {
    options.release.set((findProperty("vex.javaRelease") as String).toInt())
    options.encoding = "UTF-8"
    options.compilerArgs.addAll(listOf("-Xlint:deprecation", "-parameters"))
}

tasks.withType<Test>().configureEach {
    useJUnitPlatform()
    jvmArgs("--enable-native-access=ALL-UNNAMED", "--add-opens", "java.base/java.lang=ALL-UNNAMED", "--sun-misc-unsafe-memory-access=allow", "-Dnet.bytebuddy.experimental=true", "-Dpolyglot.engine.WarnInterpreterOnly=false")
    testLogging {
        events("failed", "skipped")
        exceptionFormat = org.gradle.api.tasks.testing.logging.TestExceptionFormat.FULL
    }
}

tasks.processResources {
    val props = mapOf("version" to project.version.toString())
    inputs.properties(props)
    filesMatching("plugin.yml") { expand(props) }
}

tasks.withType<Jar>().configureEach {
    isPreserveFileTimestamps = false
    isReproducibleFileOrder = true
}

tasks.shadowJar {
    archiveBaseName.set("vex-loader")
    archiveClassifier.set("")
    mergeServiceFiles()
    // js-community is a POM-only aggregator; shadow would try to unzip the .pom.
    dependencies {
        exclude { dep -> dep.moduleArtifacts.isNotEmpty() && dep.moduleArtifacts.all { it.file.extension == "pom" } }
    }
    // Truffle/GraalJS carry signature files from upstream jars; they are invalid after merging.
    exclude("META-INF/*.SF", "META-INF/*.DSA", "META-INF/*.RSA")
    manifest {
        attributes(
            "Implementation-Title" to "VexLoader",
            "Implementation-Version" to project.version,
            "Enable-Native-Access" to "ALL-UNNAMED",
        )
    }
}

/**
 * Shadow's service-file merge dropped the TRegex provider (the jar ended up with only the JS provider, and
 * GraalJS then fails with "No language for id regex found"). Re-merge every META-INF/services file from the
 * runtime classpath into the shaded jar ourselves.
 */
tasks.shadowJar {
    doLast {
        val jar = archiveFile.get().asFile
        val merged = linkedMapOf<String, LinkedHashSet<String>>()
        val runtimeJars = project.configurations.getByName("runtimeClasspath").files.filter { f -> f.extension == "jar" }
        for (dep in runtimeJars) {
            ZipFile(dep).use { z ->
                z.entries().asSequence().filter { e -> e.name.startsWith("META-INF/services/") && !e.isDirectory }.forEach { e ->
                    val lines = z.getInputStream(e).bufferedReader().readLines().map { l -> l.trim() }.filter { l -> l.isNotEmpty() && !l.startsWith("#") }
                    merged.getOrPut(e.name) { LinkedHashSet() }.addAll(lines)
                }
            }
        }
        val tmp = File(jar.parentFile, jar.name + ".tmp")
        ZipFile(jar).use { z ->
            ZipOutputStream(tmp.outputStream().buffered()).use { out ->
                val written = HashSet<String>()
                z.entries().asSequence().forEach { e ->
                    val entry = ZipEntry(e.name)
                    entry.time = 315532800000L
                    out.putNextEntry(entry)
                    if (!e.isDirectory) {
                        val replacement = merged[e.name]
                        if (replacement != null) out.write((replacement.joinToString("\n") + "\n").toByteArray())
                        else z.getInputStream(e).use { inp -> inp.copyTo(out) }
                    }
                    out.closeEntry()
                    written.add(e.name)
                }
                for ((name, lines) in merged) {
                    if (name in written) continue
                    val entry = ZipEntry(name)
                    entry.time = 315532800000L
                    out.putNextEntry(entry)
                    out.write((lines.joinToString("\n") + "\n").toByteArray())
                    out.closeEntry()
                }
            }
        }
        jar.delete()
        tmp.renameTo(jar)
        println("Re-merged ${merged.size} service files into ${jar.name}")
    }
}

tasks.jar { enabled = false }
tasks.assemble { dependsOn(tasks.shadowJar) }

/** Copies the shadow jar to ../public and writes vex-loader.json next to it. */
val publishToWeb by tasks.registering {
    group = "vex"
    description = "Copies the loader jar into ../public for the web app's jar export"
    dependsOn(tasks.shadowJar)
    doLast {
        val jar = tasks.shadowJar.get().archiveFile.get().asFile
        val publicDir = rootDir.resolve("../public")
        publicDir.mkdirs()
        val target = publicDir.resolve("vex-loader.jar")
        jar.copyTo(target, overwrite = true)
        val digest = MessageDigest.getInstance("SHA-256").digest(target.readBytes()).joinToString("") { "%02x".format(it) }
        publicDir.resolve("vex-loader.json").writeText(
            """{"version":"${project.version}","size":${target.length()},"sha256":"$digest","builtAt":"${Instant.now()}","paperApi":"26.3","graaljs":"$graalVersion"}
"""
        )
        println("Published ${target.length() / 1024 / 1024} MB jar to ${target.absolutePath}")
    }
}
