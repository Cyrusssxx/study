/* 408刷题 PWA - Service Worker
 * 预缓存拆分为两层，避免每次部署都强制重下 3.79MB：
 *   APP_PRECACHE  —— 应用外壳（页面/样式/脚本/图标/元数据），体积 ~380KB，
 *                    变化频率低；哈希注入 APP_VER。
 *   DATA_PRECACHE —— 数据文件（题库/笔记/导图/打卡表），体积大（~5MB），
 *                    安装时一并预取（失败不阻塞），但按 DATA_VER 隔离；
 *                    运行时按需缓存，离线可用。
 * 第三层（不进任何预缓存清单）：
 *   LAZY_DATA     —— 懒加载数据文件，只有打开对应页面才拉取（首屏零成本）。
 *                    它不能按 DATA_VER 归口：DATA_VER 只由 DATA_PRECACHE 内容算出，
 *                    改这些文件时 DATA_VER 不变，缓存优先就会一直命中旧数据；
 *                    按 APP_VER 归口同样失效（改数据不动外壳）。故单独算 LAZY_VER。
 * APP_VER / DATA_VER / LAZY_VER 由构建脚本 tools/build_sw.py 依据各自资源内容自动算哈希生成，
 * 单一真源是下方三个数组；手动编辑版本行会被下次构建覆盖。
 *
 * 关键收益：① 首页只依赖外壳 + 几百字节的 meta.json，不再因题库变化被迫重下；
 *          ② 只改数据不改外壳时，APP_VER 不变 → 外壳零重下；反之亦然；
 *          ③ 懒加载数据既不占首屏，改完也能凭 LAZY_VER 正确失效。
 */
const APP_VER = 'quiz408-app-408b99750b';
const DATA_VER = 'quiz408-data-353196cd18';
const LAZY_VER = 'quiz408-lazy-b3d950f501';

// 应用外壳：保证离线骨架与最新脚本。meta.json 仅几百字节，随外壳一起预缓存。
const APP_PRECACHE = [
    'index.html',
    'quiz.html',
    'zhenti.html',
    'wrong.html',
    'favorites.html',
    'search.html',
    'stats.html',
    'exam.html',
    'daka.html',
    'dati.html',
    'notes.html',
    'focus.html',
    'figs.html',
    'map.html',
    'cn_graph.html',
    'code.html',
    'algo.html',
    'cards.html',
    'daily.html',
    'plan.html',
    'compare.html',
    'manifest.webmanifest',
    'css/style.css',
    'js/common.js',
    'js/note_format.js',
    'js/background.js',
    'js/lightbox.js',
    'js/backend.js',
    'js/daily.js',
    'js/cards.js',
    'js/compare.js',
    'js/zhenti.js',
    'js/note_richtext.js',
    'js/sort_demo.js',
    'js/explain_inline.js',
    'data/meta.json',
    'icons/icon-192.png',
    'icons/icon-512.png',
    'vendor/highlight/highlight.min.js',
    'vendor/highlight/github.min.css',
    'vendor/highlight/github-dark.min.css',
    'vendor/katex/katex.min.css',
    'vendor/katex/fonts/KaTeX_AMS-Regular.woff2',
    'vendor/katex/fonts/KaTeX_Caligraphic-Bold.woff2',
    'vendor/katex/fonts/KaTeX_Caligraphic-Regular.woff2',
    'vendor/katex/fonts/KaTeX_Fraktur-Bold.woff2',
    'vendor/katex/fonts/KaTeX_Fraktur-Regular.woff2',
    'vendor/katex/fonts/KaTeX_Main-Bold.woff2',
    'vendor/katex/fonts/KaTeX_Main-BoldItalic.woff2',
    'vendor/katex/fonts/KaTeX_Main-Italic.woff2',
    'vendor/katex/fonts/KaTeX_Main-Regular.woff2',
    'vendor/katex/fonts/KaTeX_Math-BoldItalic.woff2',
    'vendor/katex/fonts/KaTeX_Math-Italic.woff2',
    'vendor/katex/fonts/KaTeX_SansSerif-Bold.woff2',
    'vendor/katex/fonts/KaTeX_SansSerif-Italic.woff2',
    'vendor/katex/fonts/KaTeX_SansSerif-Regular.woff2',
    'vendor/katex/fonts/KaTeX_Script-Regular.woff2',
    'vendor/katex/fonts/KaTeX_Size1-Regular.woff2',
    'vendor/katex/fonts/KaTeX_Size2-Regular.woff2',
    'vendor/katex/fonts/KaTeX_Size3-Regular.woff2',
    'vendor/katex/fonts/KaTeX_Size4-Regular.woff2',
    'vendor/katex/fonts/KaTeX_Typewriter-Regular.woff2'
];

// 数据文件：体积大，按需/预取缓存，与外壳版本解耦。
const DATA_PRECACHE = [
    'data/os.json',
    'data/co.json',
    'data/ds.json',
    'data/cn.json',
    'data/chongci.json',
    'data/ds_daka.json',
    'data/ds_code.json',
    'data/cards.json',
    'data/compare_extra.json',
    'data/focus_points.json',
    'data/dati.json',
    'data/note_alias.json',
    'data/zt_bigq_kp.json',
    'data/zt_kp.json',
    'data/zt_choice_chapter.json',
    'data/papers.json',
    'data/ds_code_extra.json',
    'data/cn_id_map.json',
    'data/notes/co_notes.json',
    'data/notes/os_notes.json',
    'data/notes/ds_notes.json',
    'data/notes/cn_notes.json',
    'data/os_flow.json',
    'data/co_flow.json',
    'data/cn_flow.json',
    'img/co_fig_von_neumann.svg',
    'img/co_fig_mem_hierarchy.svg',
    'img/co_fig_cache_map.svg',
    'img/co_fig_lru_replace.svg',
    'img/co_fig_pipeline.svg',
    'img/co_fig_io_modes.svg',
    'img/co_fig_ieee754.svg',
    'img/co_fig_float_add.svg',
    'img/co_fig_sram_dram.svg',
    'img/co_fig_interleave.svg',
    'img/co_fig_cycle_periods.svg',
    'img/co_fig_alu_overflow.svg',
    'img/co_fig_mul_flow.svg',
    'img/co_fig_muldiv_overflow.svg',
    'img/co_fig_stack_frame.svg',
    'img/co_fig_datapath_timing.svg',
    'img/co_fig_loop_asm.svg',
    'img/co_fig_dma_phase.svg',
    'img/co_fig_cycle_vs_interleave.svg',
    'img/co_fig_exception_class.svg',
    'img/os_fig_kernel_arch.svg',
    'img/os_fig_ssd_ftl.svg',
    'img/os_fig_page_reclaim.svg',
    'img/os_fig_mount.svg',
    'img/os_fig_io_iface.svg',
    'img/ds_fig_cross_linked_list.svg',
    'img/ds_fig_adj_multi_list.svg',
    'img/co_fig_instr_exec_flow.svg',
    'img/co_fig_program_query_io.svg',
    'img/co_fig_int_save_owner.svg',
    'img/co_fig_ssd_limits.svg',
    'img/co_fig_two_level_page.svg',
    'img/co_fig_disk_io_stages.svg',
    'img/co_fig_io_dma_datapath.svg',
    'img/co_fig_io_read_path.svg',
    'img/cn_fig_icmp.svg',
    'img/cn_fig_multicast_mac.svg',
    'img/cn_fig_ipv6_transition.svg',
    'img/co_fig_flynn.svg',
    'img/co_fig_segpage.svg',
    'img/ds_fig_forest_btree.svg',
    'img/ds_fig_sparse_matrix.svg',
    'img/co_fig_addressing.svg',
    'img/co_fig_cpu_mem_path.svg',
    'img/co_fig_single_bus.svg',
    'img/co_fig_dedicated_path.svg',
    'img/co_fig_microprogram.svg',
    'img/co_fig_mem_expand.svg',
    'img/co_fig_instr_cycle.svg',
    'img/co_fig_bus_structure.svg',
    'img/co_fig_bus_timing.svg',
    'img/co_fig_cache_hit.svg',
    'img/co_fig_cache_write.svg',
    'img/co_fig_cache_miss_dirty_fill.svg',
    'img/co_fig_code_numberline.svg',
    'img/co_fig_io_interface.svg',
    'img/ds_fig_linked_list_ops.svg',
    'img/ds_fig_stack_top.svg',
    'img/ds_fig_circular_queue.svg',
    'img/ds_fig_bintree_props.svg',
    'img/ds_fig_traversal.svg',
    'img/ds_fig_thread_tree.svg',
    'img/ds_fig_graph_storage.svg',
    'img/ds_fig_mst.svg',
    'img/ds_fig_topo_critical.svg',
    'img/ds_fig_bsearch_tree.svg',
    'img/ds_fig_avl_rotate.svg',
    'img/ds_fig_rbtree.svg',
    'img/ds_fig_btree_split.svg',
    'img/ds_fig_hash_collision.svg',
    'img/ds_fig_shell_sort.svg',
    'img/ds_fig_heap_sort.svg',
    'img/ds_fig_loser_tree.svg',
    'img/ds_fig_seqlist_move.svg',
    'img/ds_fig_kmp_next.svg',
    'img/ds_fig_huffman.svg',
    'img/ds_fig_bfs_dfs.svg',
    'img/ds_fig_bplus_tree.svg',
    'img/ds_fig_quicksort_partition.svg',
    'img/ds_fig_merge_sort.svg',
    'img/ds_fig_insert_sort.svg',
    'img/ds_fig_select_sort.svg',
    'img/ds_fig_merge_compare.svg',
    'img/ds_fig_radix_sort.svg',
    'img/ds_fig_dijkstra_table.svg',
    'img/ds_fig_adjmatrix.svg',
    'img/ds_fig_merge_tree.svg',
    'img/ds_fig_replace_select.svg',
    'img/cn_fig_2_3.png',
    'img/cn_fig_dhcp_dora.svg',
    'img/cn_fig_arp_resolve.svg',
    'img/cn_fig_nat_napt.svg',
    'img/cn_fig_dns_query.svg',
    'img/cn_fig_ip_mac_hop.svg',
    'img/cn_fig_eth_frame.svg',
    'img/cn_fig_csma_cd.svg',
    'img/cn_fig_switch_learn.svg',
    'img/cn_fig_web_visit_seq.svg',
    'img/cn_fig_gbn_sr.svg',
    'img/cn_fig_channel_util.svg',
    'img/cn_fig_tcp_wave.svg',
    'img/cn_fig_tcp_cwnd.svg',
    'img/cn_fig_crc.svg',
    'img/cn_fig_delay_4.svg',
    'img/cn_fig_csma_ca.svg',
    'img/cn_fig_rts_cts_handshake.svg',
    'img/cn_fig_ppp_frame.svg',
    'img/cn_fig_tcp_fastretx.svg',
    'img/cn_fig_dll_frame.svg',
    'img/cn_fig_ipv4_header.svg',
    'img/cn_fig_ip_fragment.svg',
    'img/cn_fig_rip_count2inf.svg',
    'img/cn_fig_tcp_zerowin.svg',
    'img/cn_fig_tcp_header.svg',
    'img/cn_fig_encap_eff.svg',
    'img/cn_fig_route_fwd.svg',
    'img/cn_fig_domain.svg',
    'img/cn_fig_http_rtt.svg',
    'img/os_fig_2_1_mem.png',
    'img/os_fig_2_2_state.png',
    'img/os_fig_3_8_paging.png',
    'img/os_fig_3_9_tlb.png',
    'img/os_fig_3_15_seg.png',
    'img/os_fig_3_18_segpaged.png',
    'img/os_fig_3_20_pagereq.png',
    'img/os_fig_4_1_fslevel.png',
    'img/os_fig_4_6_dir1.png',
    'img/os_fig_4_7_dir2.png',
    'img/os_fig_4_8_tree.png',
    'img/os_fig_4_9_dag.png',
    'img/os_fig_4_11_link.png',
    'img/os_fig_4_12_fat.png',
    'img/os_fig_mixed_index.jpg',
    'img/os_fig_inode_lookup.svg',
    'img/os_fig_inode_flow.svg',
    'img/os_fig_contig_alloc.svg',
    'img/os_fig_implicit_link.svg',
    'img/os_fig_fat_alloc.svg',
    'img/os_fig_index_alloc.svg',
    'img/os_fig_5_15_spool.png',
    'img/os_fig_5_22_fcfs.png',
    'img/os_fig_5_23_sstf.png',
    'img/os_fig_5_24_scan.png',
    'img/os_fig_5_25_cscan.png',
    'img/os_fig_5_26_look.png',
    'img/os_fig_pc_buffer.svg',
    'img/os_fig_rw_count.svg',
    'img/os_fig_philosopher.svg',
    'img/os_fig_precedence.svg',
    'img/os_fig_banker.svg',
    'img/os_fig_sched_metric.svg',
    'img/os_fig_sched_gantt.svg',
    'img/os_fig_srtn_rr.svg',
    'img/os_fig_mlfq.svg',
    'img/os_fig_page_replace.svg',
    'img/os_fig_belady.svg',
    'img/os_fig_clock.svg',
    'img/os_fig_alloc_policy.svg',
    'img/os_fig_io_layer.svg',
    'img/os_fig_io_control.svg',
    'img/os_fig_disk_time.svg',
    'img/os_fig_buffer.svg',
    'img/os_fig_thread_models.svg',
    'img/os_fig_va_translate.svg',
    'img/os_fig_2level_addr.svg',
    'img/os_fig_alloc_algo.svg',
    'img/os_fig_group_link.svg',
    'img/os_fig_dev_alloc.svg',
    'img/os_fig_peterson.svg',
    'img/os_fig_rag_reduce.svg',
    'img/os_fig_file_logic.svg',
    'img/os_fig_disk_format.svg',
    'img/os_fig_dual_mode.svg',
    'img/os_fig_int_type.svg',
    'img/os_fig_syscall.svg',
    'img/os_fig_vm.svg',
    'img/co_fig_instr_format.svg',
    'img/co_fig_int_flow.svg',
    'img/co_fig_int_mask.svg',
    'img/co_fig_pipeline_hazard.svg',
    'img/co_fig_perf_metrics.svg',
    'img/co_fig_utf8.svg',
    'img/co_fig_endian.svg',
    'img/co_fig_cpu_regs.svg',
    'img/os_fig_5_27_clook.png',
    'data/sub_all.txt',
    'data/sub_os.txt',
    'data/sub_os_full.txt',
    'data/sub_os_opts.txt',
    'data/co_map.json',
    'img/os_fig_fcb_inode.svg',
    'img/cn_fig_nyquist_shannon.svg',
    'img/co_fig_x86_asm.svg',
    'img/ds_fig_graph_terms.svg',
    'img/os_fig_eat.svg',
    'img/os_fig_var_location.svg',
    'img/cn_fig_vc_datagram.svg',
    'img/co_fig_sign_extend.svg',
    'img/ds_fig_queue_ptr.svg',
    'img/co_fig_shift_ops.svg',
    'img/os_fig_deadlock_rag.svg',
    'img/cn_fig_media.svg',
    'img/ds_fig_ext_sort.svg',
    'img/co_fig_locality.svg',
    'img/os_fig_dev_ctrl.svg',
    'img/cn_fig_ospf.svg',
    'img/ds_fig_linkstack.svg',
    'img/co_fig_cache_multi.svg',
    'img/os_fig_sem_state.svg',
    'img/cn_fig_subnet.svg',
    'img/ds_fig_bst_delete.svg',
    'img/co_fig_vm_page.svg',
    'img/cn_fig_router.svg',
    'img/ds_fig_topo.svg',
    'img/os_fig_driver_if.svg',
    'img/os_fig_mem_protect.svg',
    'img/os_fig_batch_phase.svg',
    'img/cn_fig_ftp.svg',
    'img/co_fig_disk_addr.svg',
    'img/os_fig_kernel_func.svg',
    'img/os_fig_proc_ctrl.svg',
    'img/cn_fig_dns_servers.svg',
    'img/cn_fig_as_route.svg',
    'img/co_fig_port_addr.svg',
    'img/os_fig_ipc.svg',
    'img/cn_fig_multiplex.svg',
    'img/os_fig_monitor.svg',
    'img/co_fig_regs.svg',
    'img/os_fig_critical.svg',
    'img/cn_fig_lpm.svg',
    'img/os_fig_lut.svg',
    'img/cn_fig_hetero.svg',
    'img/cn_fig_proto_svc.svg',
    'img/cn_fig_shared_eth.svg',
    'img/co_fig_bus_bw.svg',
    'img/co_fig_pc_rel.svg',
    'img/os_fig_vmem.svg',
    'img/os_fig_sched.svg',
    'img/co_fig_burst.svg',
    'img/cn_fig_mail.svg',
    'img/os_fig_osfunc.svg',
    'img/os_fig_timeshare.svg',
    'img/os_fig_realtime.svg',
    'img/co_fig_int_cast.svg',
    'img/co_fig_layer_lang.svg',
    'img/cn_fig_mail_sys.svg',
    'img/cn_fig_transport.svg',
    'img/cn_fig_cs_model.svg',
    'img/cn_fig_wan.svg',
    'img/cc_extra_http_rtt.png',
    'img/cc_q117_bst.svg',
    'img/cc_q117_rbcolors.svg',
    'img/cc_q24_forest.svg',
    'img/cc_q24_bintree.svg'
];

// 懒加载资源：按前缀归口，不进任何预缓存清单（首屏零成本、按需拉取），
// 但必须有自己的版本命名空间——改了这些文件时 APP_VER/DATA_VER 都不变，
// 若沿用缓存优先就会一直命中旧图/旧数据。LAZY_VER 由构建脚本按这些目录实际内容算出。
const LAZY_PREFIXES = [
    'data/algo_notes.json',
    'data/dati_zt.json',          // 大题专项真源（828K，只在打开 dati.html 时拉取）
    'data/daka_figs/',
    'data/ds_figs/',
    'data/os_figs/',
    'data/cn_figs/',
    'data/co_figs/',
    'data/dati_figs/',
    'data/zt/',
    'data/zt_svg/',
    'data/zt_img/'
];

self.addEventListener('install', (e) => {
    e.waitUntil((async () => {
        // 外壳必缓存（保证离线骨架）。若同名缓存已存在（本层版本未变），跳过重下，省流量。
        const appCache = await caches.open(APP_VER);
        if ((await appCache.keys()).length === 0) {
            await Promise.allSettled(
                APP_PRECACHE.map(u => appCache.add(new Request(u, { cache: 'reload' })))
            );
        }
        // 数据预取：个别失败不阻塞（运行时仍会按需补缓存）。版本未变则跳过重下。
        const dataCache = await caches.open(DATA_VER);
        if ((await dataCache.keys()).length === 0) {
            await Promise.allSettled(
                DATA_PRECACHE.map(u => dataCache.add(new Request(u, { cache: 'reload' })))
            );
        }
        await self.skipWaiting();
    })());
});

self.addEventListener('activate', (e) => {
    e.waitUntil((async () => {
        const keys = await caches.keys();
        await Promise.all(keys.filter(k =>
            (k.startsWith('quiz408-app-') && k !== APP_VER) ||
            (k.startsWith('quiz408-data-') && k !== DATA_VER) ||
            (k.startsWith('quiz408-lazy-') && k !== LAZY_VER)
        ).map(k => caches.delete(k)));
        await self.clients.claim();
    })());
});

// 缓存策略（分层）：
// - 页面/HTML、JS、CSS、manifest → 网络优先：保证线上更新后拿到最新页面与脚本，离线回退缓存
// - 数据/图片/图标 → 缓存优先（离线优先）：未命中走网络并回填对应版本缓存
//   其中 LAZY_PREFIXES 命中的资源回填到 LAZY_VER 命名空间（不进预缓存、首屏不下载）
self.addEventListener('fetch', (e) => {
    if (e.request.method !== 'GET') return;

    const url = new URL(e.request.url);
    const isSameOrigin = url.origin === location.origin;
    const path = url.pathname;
    const isDocOrCode = e.request.mode === 'navigate'
        || path.endsWith('.html')
        || path.endsWith('.js')
        || path.endsWith('.css')
        || path.endsWith('.webmanifest')
        || path.endsWith('/');

    if (isDocOrCode) {
        e.respondWith(
            fetch(e.request).then(resp => {
                if (resp && resp.ok && isSameOrigin) {
                    caches.open(APP_VER).then(c => c.put(e.request, resp.clone()));
                }
                return resp;
            }).catch(() => caches.match(e.request, { ignoreSearch: true }))
        );
        return;
    }

    // 数据/图片/图标：按资源归属选择缓存命名空间（懒加载层 / 数据层 / 外壳层）。
    // 三者必须互斥：懒加载前缀优先判定，避免被外壳层「吃掉」而长期命中旧内容。
    const inLazy = LAZY_PREFIXES.some(u => path.includes('/' + u));
    const inData = !inLazy && DATA_PRECACHE.some(u => path.endsWith('/' + u) || path === '/' + u);
    const isDataJson = inData && path.endsWith('.json');

    // 数据 JSON（题库/笔记等）：网络优先 —— 在线时永远拿最新数据（改题后刷新一次即见），
    // 离线/网络失败回退缓存。外壳(HTML/JS/CSS)同策略；旧 cache-first 需「两次刷新」才能
    // 越过 install 预取时序，用户改完题刷新一次仍看到旧数据，投诉不断。
    if (isDataJson) {
        e.respondWith((async () => {
            try {
                const resp = await fetch(e.request);
                if (resp && resp.ok && isSameOrigin) {
                    const c = await caches.open(DATA_VER);
                    c.put(e.request, resp.clone());
                }
                return resp;
            } catch (err) {
                const hit = await caches.match(e.request, { ignoreSearch: true });
                return hit || Response.error();
            }
        })());
        return;
    }

    // 图片/懒加载资源：缓存优先（量大、更新少，网络优先会拖慢加载）。
    const cacheName = inLazy ? LAZY_VER : (inData ? DATA_VER : APP_VER);
    e.respondWith((async () => {
        const hit = await caches.match(e.request, { ignoreSearch: true });
        if (hit) return hit;
        const resp = await fetch(e.request);
        if (resp.ok && isSameOrigin) {
            const c = await caches.open(cacheName);
            c.put(e.request, resp.clone());
        }
        return resp;
    })());
});
